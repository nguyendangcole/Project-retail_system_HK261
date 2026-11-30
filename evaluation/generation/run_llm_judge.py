"""Score policy-RAG answers with a separate Ollama judge model.

The judge receives the question, expected facts/sections from the labelled dataset,
the generated answer, and the returned citation sections.  It produces a constrained
JSON verdict for each case.  This is supplementary evaluation: it does not replace
the deterministic metrics in ``run_policy_scale_eval.py`` or human review.
"""
from __future__ import annotations

import argparse
import json
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen


def call_judge(base_url: str, model: str, prompt: str, timeout: float) -> tuple[dict[str, Any], float, str | None]:
    request = Request(
        f"{base_url.rstrip('/')}/api/chat",
        data=json.dumps(
            {
                "model": model,
                "stream": False,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are a strict evaluator of a retrieval-augmented policy answer. "
                            "Return only one JSON object, with no markdown or explanation outside JSON."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                "options": {"temperature": 0, "num_predict": 256},
            }
        ).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    started = time.perf_counter()
    try:
        with urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read().decode("utf-8"))
        raw = str((payload.get("message") or {}).get("content") or "").strip()
        start, end = raw.find("{"), raw.rfind("}")
        if start < 0 or end < start:
            raise ValueError(f"judge did not return a JSON object: {raw[:300]}")
        return json.loads(raw[start : end + 1]), (time.perf_counter() - started) * 1000, None
    except Exception as exc:  # network, model, and JSON failures are recorded per case
        return {}, (time.perf_counter() - started) * 1000, str(exc)


def ratio(items: list[dict[str, Any]], field: str) -> float | None:
    values = [item[field] for item in items if isinstance(item.get(field), bool)]
    return round(sum(values) / len(values), 4) if values else None


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    values = sorted(values)
    return round(values[min(len(values) - 1, round((len(values) - 1) * p))], 2)


def build_prompt(case: dict[str, Any], row: dict[str, Any]) -> str:
    kind = case["kind"]
    return f"""Evaluate this policy-RAG answer. Use only the labelled expectations and citation metadata below.

Question: {case['question']}
Case type: {kind}
Expected policy sections: {case.get('expected_sections', [])}
Required fact alternatives: {case.get('required_any', [])}
Forbidden fact alternatives: {case.get('forbidden_any', [])}
Returned citation sections: {row.get('citation_sections', [])}
Inline citation markers: {row.get('citation_markers', [])}
Answer to evaluate: {row.get('answer', '')}

Rules:
- For a supported case, factual_correct is true only if every required fact group is addressed and no forbidden fact is asserted.
- For a supported case, citation_supported is true only if the answer has usable inline citations and at least one returned citation section is expected.
- For an unsupported case, refusal_correct is true only if the answer clearly states that the requested information is unavailable; do not treat a speculative answer as a refusal.
- grounded is true for a supported case only when factual_correct and citation_supported are true; for an unsupported case only when refusal_correct is true.
- score is an integer from 1 to 5.
- Type requirements are mandatory: for supported cases use booleans for factual_correct and citation_supported and null for refusal_correct. For unsupported cases use booleans for refusal_correct and grounded, and null for factual_correct and citation_supported.

Return exactly this JSON schema:
{{"factual_correct": true, "citation_supported": true, "refusal_correct": null, "grounded": true, "score": 5, "reason": "short reason"}}
"""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--answers", type=Path, required=True)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--model", default="qwen2.5:7b")
    parser.add_argument("--ollama-url", default="http://127.0.0.1:11434")
    parser.add_argument("--timeout", type=float, default=420.0)
    parser.add_argument("--resume", action="store_true", help="Resume completed case IDs from an existing output file.")
    args = parser.parse_args()

    answer_report = json.loads(args.answers.read_text(encoding="utf-8"))
    source_cases = json.loads(args.dataset.read_text(encoding="utf-8"))["cases"]
    expected = {str(case["id"]): case for case in source_cases}
    results: list[dict[str, Any]] = []
    if args.resume and args.output.exists():
        previous = json.loads(args.output.read_text(encoding="utf-8"))
        results = list(previous.get("cases") or [])
    completed_ids = {str(item.get("id")) for item in results}
    rows = [row for row in answer_report.get("cases") or [] if str(row.get("id")) not in completed_ids]
    total = len(answer_report.get("cases") or [])
    for position, row in enumerate(rows, len(results) + 1):
        case = expected.get(str(row.get("id")))
        if case is None:
            raise ValueError(f"case {row.get('id')!r} is not present in dataset")
        verdict, latency_ms, error = call_judge(args.ollama_url, args.model, build_prompt(case, row), args.timeout)
        result = {
            "id": row["id"],
            "kind": case["kind"],
            "language": case["language"],
            "judge_latency_ms": round(latency_ms, 2),
            "judge_error": error,
            "verdict": verdict,
        }
        results.append(result)
        checkpoint = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "judge_model": args.model,
            "answers_source": str(args.answers),
            "dataset": str(args.dataset),
            "complete": False,
            "cases": results,
        }
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(checkpoint, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[{position}/{total}] {row['id']} judged={'ok' if not error else 'ERROR'}", flush=True)

    successful = [item for item in results if not item["judge_error"]]
    supported = [item for item in successful if item["kind"] == "supported"]
    unsupported = [item for item in successful if item["kind"] == "unsupported"]
    scores = [float(item["verdict"].get("score")) for item in successful if isinstance(item["verdict"].get("score"), (int, float))]
    latencies = [item["judge_latency_ms"] for item in successful]
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "judge_model": args.model,
        "answers_source": str(args.answers),
        "dataset": str(args.dataset),
        "complete": len(results) == total,
        "limitations": [
            "LLM-as-a-Judge is supplementary and can be biased or inconsistent.",
            "The judge sees labelled fact groups and citation section metadata, not the full source document.",
            "This small sample is not a final model-quality benchmark.",
        ],
        "summary": {
            "cases": len(results),
            "judge_success_rate": round(len(successful) / len(results), 4) if results else None,
            "supported_factual_accuracy": ratio([item["verdict"] for item in supported], "factual_correct"),
            "supported_citation_support": ratio([item["verdict"] for item in supported], "citation_supported"),
            "unsupported_refusal_accuracy": ratio([item["verdict"] for item in unsupported], "refusal_correct"),
            "groundedness": ratio([item["verdict"] for item in successful], "grounded"),
            "mean_judge_score": round(statistics.fmean(scores), 2) if scores else None,
            "judge_latency_ms": {"p50": percentile(latencies, 0.5), "p95": percentile(latencies, 0.95)},
        },
        "cases": results,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
