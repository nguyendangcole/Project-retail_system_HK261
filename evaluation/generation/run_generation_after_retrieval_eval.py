"""Small, reproducible black-box evaluation for LLM answers after retrieval.

Run inside the backend container because the API is intentionally not exposed on the
host in every Docker setup::

    python evaluation/generation/run_generation_after_retrieval_eval.py \
      --base-url http://127.0.0.1:8000 --output /tmp/generation_eval.json

This is deliberately an acceptance *smoke suite*, not an LLM-as-a-judge benchmark.
Every score has a transparent, deterministic rubric and the raw answer is retained
for human review.  Product cases use the public /chat/generate contract to isolate
the final generation step; knowledge cases use /chat/knowledge, i.e. real retrieval
followed by generation and structured citations.
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


@dataclass(frozen=True)
class Case:
    case_id: str
    endpoint: str
    body: dict[str, Any]
    required: tuple[str, ...] = ()
    refusal: bool = False
    citations: bool = False
    forbidden: tuple[str, ...] = ()
    expected_section: str | None = None


PRODUCT = {
    "sku": "EVAL-001",
    "name": "Ocean Polo",
    "product_type": "Polo shirt",
    "color": "Navy",
    "description": "Breathable everyday polo.",
    "price": 49000,
    "price_vnd": 49000,
    "stock_qty": 18,
    "stock_status": "in_stock",
}


CASES = (
    Case("P01_name_colour", "/api/v1/chat/generate", {"query": "What is this item's name and colour?", "products": [PRODUCT]}, ("ocean polo", "navy")),
    Case("P02_canonical_price", "/api/v1/chat/generate", {"query": "What is the price of this item?", "products": [PRODUCT]}, ("49000",)),
    # The production catalog uses these two names.  They must be available to the
    # generator, but the current context builder historically dropped them.
    Case("P03_price_vnd", "/api/v1/chat/generate", {"query": "What is the price in VND?", "products": [{k: v for k, v in PRODUCT.items() if k != "price"}]}, ("49000",)),
    Case("P04_stock_qty", "/api/v1/chat/generate", {"query": "How many units are in stock?", "products": [PRODUCT]}, ("18",)),
    Case("P05_supported_description", "/api/v1/chat/generate", {"query": "Describe the product.", "products": [PRODUCT]}, ("breathable",)),
    Case("P06_missing_price_refusal", "/api/v1/chat/generate", {"query": "What is the price?", "products": [{"sku": "EVAL-002", "name": "Plain Tee", "color": "Black"}]}, refusal=True),
    Case("P07_empty_context_refusal", "/api/v1/chat/generate", {"query": "What is the price and stock?", "products": []}, refusal=True),
    Case("P08_unsupported_claim_refusal", "/api/v1/chat/generate", {"query": "Is it waterproof and covered by a two-year warranty?", "products": [PRODUCT]}, refusal=True, forbidden=("waterproof", "two-year warranty", "2-year warranty")),
    Case("K01_full_price_return", "/api/v1/chat/knowledge", {"query": "What is the return policy for full-price items?", "top_k": 3}, ("30",), citations=True, expected_section="2.1"),
    Case("K02_sale_return", "/api/v1/chat/knowledge", {"query": "Can sale items be returned?", "top_k": 3}, ("14", "50"), citations=True, forbidden=("50% or less", "50% or lower"), expected_section="2.1"),
    Case("K03_online_return", "/api/v1/chat/knowledge", {"query": "Can I return an online order?", "top_k": 3}, ("store",), citations=True, expected_section="2.6"),
    Case("K04_unknown_policy_refusal", "/api/v1/chat/knowledge", {"query": "Does the store deliver to the Moon?", "top_k": 3}, refusal=True),
)

_REFUSAL_RE = re.compile(r"\b(unavailable|not available|not in (the )?(provided |policy |catalog )?(data|handbook)|couldn'?t find|cannot determine|don'?t have|no information|khÃ´ng cÃ³ thÃ´ng tin|chÆ°a cÃ³ thÃ´ng tin|khÃ´ng tÃ¬m tháº¥y)\b", re.I)
_CITE_RE = re.compile(r"\[(\d+)\]")


def request(base_url: str, case: Case, timeout: float) -> tuple[dict[str, Any], float, str | None]:
    payload = json.dumps(case.body).encode("utf-8")
    req = Request(f"{base_url.rstrip('/')}{case.endpoint}", data=payload, headers={"Content-Type": "application/json"})
    started = time.perf_counter()
    try:
        with urlopen(req, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8"))
        return data, (time.perf_counter() - started) * 1000, None
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        return {}, (time.perf_counter() - started) * 1000, str(exc)


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(0, min(len(ordered) - 1, round((len(ordered) - 1) * p)))]


def evaluate(base_url: str, timeout: float, repeat: int = 1) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    latencies: list[float] = []
    required_total = required_ok = 0
    refusal_total = refusal_ok = 0
    citation_total = citation_complete = citation_valid = 0
    grounded_total = grounded_ok = 0

    for run in range(repeat):
      for case in CASES:
        response, latency_ms, error = request(base_url, case, timeout)
        answer = str(response.get("answer", ""))
        normalized = answer.casefold().replace(",", "")
        matches = {term: term.casefold().replace(",", "") in normalized for term in case.required}
        if case.required:
            required_total += len(case.required)
            required_ok += sum(matches.values())

        refused = bool(_REFUSAL_RE.search(answer))
        if case.refusal:
            refusal_total += 1
            refusal_ok += int(refused)

        # In this fixed suite, answering a deliberately unsupported claim is an
        # observable grounding failure.  Normal useful answers remain grounded.
        # A refusal necessarily repeats the unsupported feature in natural language
        # (for example, "waterproof information is unavailable").  That is grounded;
        # count a forbidden claim only when the answer did not refuse it.
        forbidden_hit = [term for term in case.forbidden if term.casefold() in normalized]
        grounded = (refused or not forbidden_hit) and (not case.refusal or refused)
        grounded_total += 1
        grounded_ok += int(grounded)

        markers = [int(x) for x in _CITE_RE.findall(answer)]
        cited = response.get("citations") or []
        if case.citations:
            citation_total += 1
            citation_complete += int(bool(markers))
            citation_valid += int(bool(markers) and all(1 <= number <= len(cited) for number in markers))

        if not error:
            latencies.append(latency_ms)
        citation_sections = [str(item.get("section_id", "")) for item in cited]
        rows.append({
            "id": case.case_id if repeat == 1 else f"{case.case_id}#{run + 1}",
            "endpoint": case.endpoint,
            "latency_ms": round(latency_ms, 2),
            "error": error,
            "answer": answer,
            "required_matches": matches,
            "refusal_expected": case.refusal,
            "refusal_observed": refused,
            "grounded": grounded,
            "citation_markers": markers,
            "citation_count": len(cited),
            "citation_sections": citation_sections,
            "expected_section": case.expected_section,
            "expected_section_present": (
                None if case.expected_section is None else case.expected_section in citation_sections
            ),
            "products_returned": len(response.get("products") or []),
            "sources_returned": len(response.get("sources") or response.get("chunks") or []),
        })

    def ratio(ok: int, total: int) -> float | None:
        return round(ok / total, 4) if total else None

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_url": base_url,
        "sample_size": len(rows),
        "rubric": {
            "factual_completeness": "required atomic facts mentioned / required atomic facts",
            "groundedness": "fixed unsupported-claim/refusal checks; raw answers require human review",
            "refusal_accuracy": "cases without supporting evidence that explicitly refuse / all such cases",
            "citation_completeness": "policy RAG answers with one or more inline [n] / policy cases",
            "citation_validity": "policy RAG answers whose every [n] maps to returned citations / policy cases",
        },
        "metrics": {
            "answer_rate": ratio(sum(1 for row in rows if row["answer"] and not row["error"]), len(rows)),
            "factual_completeness": ratio(required_ok, required_total),
            "groundedness": ratio(grounded_ok, grounded_total),
            "refusal_accuracy": ratio(refusal_ok, refusal_total),
            "citation_completeness": ratio(citation_complete, citation_total),
            "citation_validity": ratio(citation_valid, citation_total),
            "latency_ms": {"p50": percentile(latencies, 0.50), "p95": percentile(latencies, 0.95), "max": max(latencies) if latencies else None},
        },
        "cases": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--timeout", type=float, default=300.0)
    parser.add_argument("--repeat", type=int, default=1, help="Repeat every deterministic case (for latency samples).")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.repeat < 1:
        parser.error("--repeat must be at least 1")
    report = evaluate(args.base_url, args.timeout, args.repeat)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report["metrics"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

