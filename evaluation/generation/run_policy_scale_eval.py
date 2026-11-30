"""Black-box evaluation of policy retrieval and generation at scale.

It deliberately uses the public API: ``/search/knowledge`` measures live Qdrant
retrieval, and ``/chat/knowledge`` measures the answer produced from that
retrieval.  Metrics are deterministic source checks, not an LLM judge.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import statistics
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


REFUSAL_RE = re.compile(
    r"\b(unavailable|not available|not in (?:the )?(?:policy |provided )?(?:data|handbook)|"
    r"could(?:n't| not) find|unable to find|cannot determine|don'?t have|no information|không có thông tin|"
    r"chưa có thông tin|không tìm thấy)\b",
    re.IGNORECASE,
)
CITATION_RE = re.compile(r"\[(\d+)\]")


def fold(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.casefold())
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def request(base_url: str, endpoint: str, body: dict[str, Any], timeout: float) -> tuple[dict[str, Any], float, str | None]:
    req = Request(
        f"{base_url.rstrip('/')}{endpoint}",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    started = time.perf_counter()
    try:
        with urlopen(req, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8")), (time.perf_counter() - started) * 1000, None
    # ``RemoteDisconnected`` can occur when a local model service is restarting
    # under memory pressure.  Keep the run auditable: record the case error and
    # continue instead of losing all preceding measurements.
    except Exception as exc:  # network/protocol/decode errors from a black-box API
        return {}, (time.perf_counter() - started) * 1000, str(exc)


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    values = sorted(values)
    return values[min(len(values) - 1, round((len(values) - 1) * p))]


def ratio(ok: int, total: int) -> float | None:
    return round(ok / total, 4) if total else None


def has_any(text: str, choices: list[str]) -> bool:
    candidate = fold(text)
    return any(fold(choice) in candidate for choice in choices)


def run_case(
    base_url: str, case: dict[str, Any], top_k: int, timeout: float, *, retrieval_only: bool = False
) -> dict[str, Any]:
    question = str(case["question"])
    expected = set(case.get("expected_sections") or [])
    search, retrieval_ms, retrieval_error = request(
        base_url, "/api/v1/search/knowledge",
        {"query": question, "top_k": top_k, "mode": "hybrid", "include_context": False, "expand_neighbors": False},
        timeout,
    )
    retrieved = [str(item.get("section_id", "")) for item in search.get("results") or []]
    ranks = [rank for rank, section in enumerate(retrieved, 1) if section in expected]

    chat, generation_ms, generation_error = ({}, 0.0, "skipped") if retrieval_only else request(
        base_url, "/api/v1/chat/knowledge",
        {"query": question, "top_k": top_k, "mode": "hybrid", "expand_neighbors": True},
        timeout,
    )
    answer = str(chat.get("answer", ""))
    citations = chat.get("citations") or []
    markers = [int(value) for value in CITATION_RE.findall(answer)]
    citation_sections = [str(item.get("section_id", "")) for item in citations]
    evidence_sufficient = chat.get("evidence_sufficient")
    evidence_reason = str(chat.get("evidence_reason", "")) if chat else ""
    supported = case["kind"] == "supported"
    facts = [has_any(answer, group) for group in case.get("required_any") or []]
    contradiction = any(has_any(answer, group) for group in case.get("forbidden_any") or [])
    refusal = bool(REFUSAL_RE.search(answer))
    citations_valid = bool(markers) and all(1 <= marker <= len(citations) for marker in markers)
    source_relevant = bool(expected & set(citation_sections)) if expected else None
    grounded = (
        (not contradiction and citations_valid and bool(source_relevant))
        if supported
        else refusal
    )
    return {
        "id": case["id"],
        "kind": case["kind"],
        "language": case["language"],
        "question": question,
        "expected_sections": sorted(expected),
        "retrieved_sections": retrieved,
        "first_relevant_rank": ranks[0] if ranks else None,
        "retrieval_ms": round(retrieval_ms, 2),
        "retrieval_error": retrieval_error,
        "answer": answer,
        "generation_ms": round(generation_ms, 2),
        "generation_error": generation_error,
        "citation_markers": markers,
        "citation_sections": citation_sections,
        "evidence_sufficient": evidence_sufficient,
        "evidence_reason": evidence_reason,
        "facts": facts,
        "contradiction": contradiction,
        "refusal": refusal,
        "citations_valid": citations_valid,
        "source_relevant": source_relevant,
        "grounded": grounded,
    }


def summarize(rows: list[dict[str, Any]], top_k: int, *, retrieval_only: bool = False) -> dict[str, Any]:
    positive = [row for row in rows if row["kind"] == "supported"]
    negative = [row for row in rows if row["kind"] == "unsupported"]
    retrieval_ok = [row for row in positive if not row["retrieval_error"]]
    generation_ok = [row for row in rows if row["answer"] and not row["generation_error"]]
    first_ranks = [row["first_relevant_rank"] for row in retrieval_ok if row["first_relevant_rank"]]
    fact_total = sum(len(row["facts"]) for row in positive)
    fact_ok = sum(sum(row["facts"]) for row in positive)
    retrieval_latency = [row["retrieval_ms"] for row in retrieval_ok]
    generation_latency = [row["generation_ms"] for row in generation_ok]
    return {
        "cases": len(rows),
        "supported_cases": len(positive),
        "unsupported_cases": len(negative),
        "retrieval": {
            f"hit_rate@{top_k}": ratio(sum(row["first_relevant_rank"] is not None for row in retrieval_ok), len(positive)),
            "top1_accuracy": ratio(sum(row["first_relevant_rank"] == 1 for row in retrieval_ok), len(positive)),
            f"mrr@{top_k}": round(statistics.fmean(1 / row["first_relevant_rank"] if row["first_relevant_rank"] else 0 for row in retrieval_ok), 4) if retrieval_ok else None,
            "errors": len(positive) - len(retrieval_ok),
            "latency_ms": {"p50": percentile(retrieval_latency, .5), "p95": percentile(retrieval_latency, .95), "max": max(retrieval_latency) if retrieval_latency else None},
        },
        "generation": ({"skipped": True} if retrieval_only else {
            "answer_rate": ratio(len(generation_ok), len(rows)),
            "factual_completeness": ratio(fact_ok, fact_total),
            "citation_completeness": ratio(sum(bool(row["citation_markers"]) for row in positive), len(positive)),
            "citation_validity": ratio(sum(row["citations_valid"] for row in positive), len(positive)),
            "citation_source_relevance": ratio(sum(bool(row["source_relevant"]) for row in positive), len(positive)),
            "evidence_gate_pass_rate": ratio(
                sum(row.get("evidence_sufficient") is True for row in generation_ok),
                len(generation_ok),
            ),
            "contradiction_rate": ratio(sum(row["contradiction"] for row in positive), len(positive)),
            "refusal_accuracy": ratio(sum(row["refusal"] for row in negative), len(negative)),
            "hallucination_rate": ratio(sum(not row["refusal"] for row in negative) + sum(row["contradiction"] for row in positive), len(rows)),
            "groundedness": ratio(sum(row["grounded"] for row in rows), len(rows)),
            "errors": len(rows) - len(generation_ok),
            "latency_ms": {"p50": percentile(generation_latency, .5), "p95": percentile(generation_latency, .95), "max": max(generation_latency) if generation_latency else None},
        }),
    }


def markdown(report: dict[str, Any]) -> str:
    summary = report["summary"]
    retrieval = summary["retrieval"]
    generation = summary["generation"]
    top_k = report["top_k"]
    hit_key = f"hit_rate@{top_k}"
    mrr_key = f"mrr@{top_k}"
    misses = [row for row in report["cases"] if row["kind"] == "supported" and row["first_relevant_rank"] is None]
    def percentage(value: float | None) -> str:
        return "n/a" if value is None else f"{value:.2%}"

    def decimal(value: float | None) -> str:
        return "n/a" if value is None else f"{value:.4f}"

    def milliseconds(value: float | None) -> str:
        return "n/a" if value is None else f"{value:.1f}"
    lines = [
        "# Policy RAG scale evaluation", "",
        f"- Run: {report['generated_at']}",
        f"- Dataset: {report['dataset']} ({summary['cases']} cases; {summary['supported_cases']} supported, {summary['unsupported_cases']} unsupported)",
        "- Retrieval: multilingual-e5-base + live Qdrant hybrid search", "- Generation: public `/api/v1/chat/knowledge` endpoint", "",
        "## Retrieval relevance", "", "| Metric | Value |", "| --- | ---: |",
        f"| Hit@{top_k} | {percentage(retrieval[hit_key])} |",
        f"| Top-1 accuracy | {percentage(retrieval['top1_accuracy'])} |",
        f"| MRR@{top_k} | {decimal(retrieval[mrr_key])} |",
        f"| Latency p50 / p95 | {milliseconds(retrieval['latency_ms']['p50'])} / {milliseconds(retrieval['latency_ms']['p95'])} ms |",
        f"| Errors / misses | {retrieval['errors']} / {len(misses)} |", "",
    ]
    if generation.get("skipped"):
        lines += ["## LLM output after retrieval", "", "Not run in this artifact.", ""]
    else:
        lines += ["## LLM output after retrieval", "", "| Metric | Value |", "| --- | ---: |",
        f"| Answer rate | {percentage(generation['answer_rate'])} |",
        f"| Factual completeness | {percentage(generation['factual_completeness'])} |",
        f"| Citation completeness / validity | {percentage(generation['citation_completeness'])} / {percentage(generation['citation_validity'])} |",
        f"| Citation source relevance | {percentage(generation['citation_source_relevance'])} |",
        f"| Evidence gate pass rate | {percentage(generation['evidence_gate_pass_rate'])} |",
        f"| Refusal accuracy (unsupported) | {percentage(generation['refusal_accuracy'])} |",
        f"| Contradiction / hallucination rate | {percentage(generation['contradiction_rate'])} / {percentage(generation['hallucination_rate'])} |",
        f"| Groundedness | {percentage(generation['groundedness'])} |",
        f"| Latency p50 / p95 | {milliseconds(generation['latency_ms']['p50'])} / {milliseconds(generation['latency_ms']['p95'])} ms |",
        ]
    lines += [
        "", "## Method and limitations", "",
        "- A positive case is grounded only when its answer has valid inline citations, a cited source from the expected section, and no hand-labelled contradictory phrase.",
        "- An unsupported case is grounded only when the answer explicitly refuses. The reported hallucination rate is unsupported non-refusals plus labelled contradictions; it is not a universal semantic hallucination detector.",
        "- The 230 supported cases are templated multilingual paraphrases of 23 hand-labelled facts. They test coverage/robustness, not 230 independently authored customer questions.",
        "- Source is the MODA handbook, not official YODY policy.",
        "", "## Retrieval misses", "",
        *(f"- {row['id']}: expected {row['expected_sections']}, got {row['retrieved_sections']}" for row in misses[:50]),
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--timeout", type=float, default=180.0)
    parser.add_argument("--limit", type=int, default=None, help="Run only the first N cases (smoke/debug).")
    parser.add_argument("--offset", type=int, default=0, help="Skip the first N selected cases (batching/resume).")
    parser.add_argument(
        "--stratified-per-language",
        type=int,
        default=None,
        help="Deterministically sample this many supported cases per language before other filters.",
    )
    parser.add_argument(
        "--stratified-unsupported",
        type=int,
        default=None,
        help="Deterministically sample this many unsupported cases for a smaller generation run.",
    )
    parser.add_argument("--supported-only", action="store_true", help="Skip unsupported/refusal cases.")
    parser.add_argument("--retrieval-only", action="store_true", help="Call /search/knowledge only; do not invoke the LLM.")
    parser.add_argument("--resume", action="store_true", help="Resume from completed case IDs in --output.")
    parser.add_argument(
        "--retry-errors",
        action="store_true",
        help="When resuming, discard previously recorded transport/time-out errors and run those case IDs again.",
    )
    parser.add_argument("--checkpoint-every", type=int, default=1, help="Persist raw rows every N cases.")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    cases = dataset["cases"]
    if args.stratified_per_language is not None or args.stratified_unsupported is not None:
        sampled: list[dict[str, Any]] = []
        if args.stratified_per_language is not None:
            if args.stratified_per_language < 1:
                parser.error("--stratified-per-language must be at least 1")
            for language in sorted({case["language"] for case in cases if case["kind"] == "supported"}):
                group = [case for case in cases if case["kind"] == "supported" and case["language"] == language]
                if args.stratified_per_language > len(group):
                    parser.error(f"requested {args.stratified_per_language} {language} cases, but only {len(group)} exist")
                indices = [round(index * (len(group) - 1) / max(args.stratified_per_language - 1, 1)) for index in range(args.stratified_per_language)]
                sampled.extend(group[index] for index in indices)
        if args.stratified_unsupported is not None:
            if args.stratified_unsupported < 1:
                parser.error("--stratified-unsupported must be at least 1")
            group = [case for case in cases if case["kind"] == "unsupported"]
            if args.stratified_unsupported > len(group):
                parser.error(f"requested {args.stratified_unsupported} unsupported cases, but only {len(group)} exist")
            indices = [round(index * (len(group) - 1) / max(args.stratified_unsupported - 1, 1)) for index in range(args.stratified_unsupported)]
            sampled.extend(group[index] for index in indices)
        cases = sampled
    if args.supported_only:
        cases = [case for case in cases if case["kind"] == "supported"]
    if args.offset:
        cases = cases[args.offset :]
    if args.limit:
        cases = cases[: args.limit]
    total = len(cases)
    rows: list[dict[str, Any]] = []
    completed_ids: set[str] = set()
    if args.resume and args.output.exists():
        previous = json.loads(args.output.read_text(encoding="utf-8"))
        rows = list(previous.get("cases") or [])
        if args.retry_errors:
            prior_count = len(rows)
            rows = [row for row in rows if not row.get("retrieval_error") and not row.get("generation_error")]
            if len(rows) != prior_count:
                print(f"retrying {prior_count - len(rows)} previously errored rows", flush=True)
        completed_ids = {str(row.get("id")) for row in rows}
        cases = [case for case in cases if case["id"] not in completed_ids]
        print(f"resuming: {len(rows)}/{total} rows already recorded", flush=True)

    def persist(*, complete: bool) -> None:
        report = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "dataset": dataset["dataset"],
            "top_k": args.top_k,
            "complete": complete,
            "expected_cases": total,
            "summary": summarize(rows, args.top_k, retrieval_only=args.retrieval_only),
            "cases": rows,
        }
        args.output.parent.mkdir(parents=True, exist_ok=True)
        # Never truncate a valid checkpoint if the disk becomes full while a
        # new one is being written.  The temporary file is created next to the
        # target so ``os.replace`` is an atomic same-volume operation.
        def atomic_write(path: Path, content: str) -> None:
            temporary = path.with_name(f".{path.name}.tmp")
            temporary.write_text(content, encoding="utf-8")
            os.replace(temporary, path)

        atomic_write(args.output, json.dumps(report, ensure_ascii=False, indent=2))
        atomic_write(args.output.with_suffix(".md"), markdown(report))

    for index, case in enumerate(cases, 1):
        row = run_case(args.base_url, case, args.top_k, args.timeout, retrieval_only=args.retrieval_only)
        rows.append(row)
        if index % max(1, args.checkpoint_every) == 0:
            persist(complete=False)
        print(f"[{len(rows)}/{total}] {row['id']} retrieval={row['first_relevant_rank']} generated={'ok' if row['answer'] else 'ERROR'}", flush=True)
    persist(complete=len(rows) == total)
    report = json.loads(args.output.read_text(encoding="utf-8"))
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
