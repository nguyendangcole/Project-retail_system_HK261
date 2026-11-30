"""Create a reproducible false-case analysis for the 230-query Policy-RAG run."""
from __future__ import annotations

import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path


def classify_case(row: dict) -> tuple[str, str]:
    """Return a mutually exclusive root-cause class for a factual-failure case."""
    if row["first_relevant_rank"] is None:
        return "A", "Expected section absent from top-5 retrieval"
    if not row["source_relevant"]:
        return "B", "Expected section retrieved but not cited in the answer"
    return "C", "Expected section cited but required fact omitted or not matched"


def topic_from_id(case_id: str) -> str:
    return "-".join(case_id.split("-")[1:-1])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--input",
        type=Path,
        default=Path("evaluation/reports/qwen3_17b_rag_230_top5_answers_20261125.json"),
    )
    parser.add_argument(
        "--markdown-output",
        type=Path,
        default=Path("evaluation/reports/policy_rag_false_case_analysis_20261125.md"),
    )
    parser.add_argument(
        "--csv-output",
        type=Path,
        default=Path("evaluation/reports/policy_rag_false_case_analysis_20261125.csv"),
    )
    args = parser.parse_args()

    report = json.loads(args.input.read_text(encoding="utf-8"))
    rows = [row for row in report["cases"] if row["kind"] == "supported"]
    fact_total = sum(len(row["facts"]) for row in rows)
    fact_ok = sum(sum(row["facts"]) for row in rows)
    failed_rows = [row for row in rows if not all(row["facts"])]
    all_missed_rows = [row for row in rows if not any(row["facts"])]
    citation_failed_rows = [row for row in rows if not row["source_relevant"]]
    union_failure_rows = [
        row for row in rows if (not all(row["facts"])) or (not row["source_relevant"])
    ]

    taxonomy_cases: Counter[str] = Counter()
    taxonomy_facts: Counter[str] = Counter()
    language = defaultdict(lambda: {"cases": 0, "facts": 0, "ok": 0, "failed_cases": 0})
    analysis_rows: list[dict] = []

    for row in rows:
        group = language[row["language"]]
        group["cases"] += 1
        group["facts"] += len(row["facts"])
        group["ok"] += sum(row["facts"])
        if not all(row["facts"]):
            group["failed_cases"] += 1

    for row in union_failure_rows:
        factual_failure = not all(row["facts"])
        citation_failure = not row["source_relevant"]
        if factual_failure:
            category, cause = classify_case(row)
        else:
            category = "D"
            cause = "Required terms matched but the citation source was not expected"
        missed_facts = sum(not item for item in row["facts"])
        if factual_failure:
            taxonomy_cases[category] += 1
            taxonomy_facts[category] += missed_facts
        analysis_rows.append(
            {
                "case_id": row["id"],
                "language": row["language"],
                "topic": topic_from_id(row["id"]),
                "question": row["question"],
                "failure_signal": (
                    "factual miss and citation irrelevance"
                    if factual_failure and citation_failure
                    else "factual miss"
                    if factual_failure
                    else "citation irrelevance only"
                ),
                "fact_checks": len(row["facts"]),
                "missed_fact_checks": missed_facts,
                "category": category,
                "root_cause": cause,
                "expected_sections": ", ".join(row["expected_sections"]),
                "first_relevant_rank": row["first_relevant_rank"],
                "retrieved_sections": ", ".join(row["retrieved_sections"]),
                "citation_sections": ", ".join(row["citation_sections"]),
            }
        )

    args.csv_output.parent.mkdir(parents=True, exist_ok=True)
    with args.csv_output.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(analysis_rows[0]))
        writer.writeheader()
        writer.writerows(analysis_rows)

    lines = [
        "# Policy-RAG false-case analysis",
        "",
        f"- Source run: {args.input.as_posix()}",
        f"- Supported queries: {len(rows)}",
        f"- Atomic expected-fact checks: {fact_total}",
        f"- Matched facts: {fact_ok} ({fact_ok / fact_total:.2%})",
        f"- Missed facts: {fact_total - fact_ok} ({(fact_total - fact_ok) / fact_total:.2%})",
        f"- Cases with at least one missed fact: {len(failed_rows)} / {len(rows)} ({len(failed_rows) / len(rows):.2%})",
        f"- Cases with every expected fact missed: {len(all_missed_rows)} / {len(rows)} ({len(all_missed_rows) / len(rows):.2%})",
        f"- Citation source relevance failures: {len(citation_failed_rows)} / {len(rows)} ({len(citation_failed_rows) / len(rows):.2%})",
        f"- Cases in either error set: {len(union_failure_rows)} / {len(rows)} ({len(union_failure_rows) / len(rows):.2%})",
        "",
        "## Mutually exclusive root-cause taxonomy",
        "",
        "| Class | Failed cases | Missed fact checks | Interpretation |",
        "| --- | ---: | ---: | --- |",
        f"| A | {taxonomy_cases['A']} | {taxonomy_facts['A']} | Expected policy section was not retrieved in the top five. |",
        f"| B | {taxonomy_cases['B']} | {taxonomy_facts['B']} | Expected section was retrieved, but the answer cited different sections. |",
        f"| C | {taxonomy_cases['C']} | {taxonomy_facts['C']} | Expected section was cited, but the answer omitted a required fact or did not match the deterministic fact rule. |",
        "",
        "## Language breakdown",
        "",
        "| Language | Cases | Factual completeness | Cases with a missed fact |",
        "| --- | ---: | ---: | ---: |",
    ]
    for name in ("vi", "vi_ascii", "en"):
        group = language[name]
        lines.append(
            f"| {name} | {group['cases']} | {group['ok'] / group['facts']:.2%} | {group['failed_cases']} |"
        )

    lines += [
        "",
        "## All factual-completeness or citation-relevance failures",
        "",
        "The classification uses priority A then B then C for factual misses. "
        "Class D identifies a citation-relevance failure whose deterministic fact checks happened to pass.",
        "",
        "| Case | Lang. | Topic | Failure signal | Missed / total facts | Class | Expected sections | Cited sections | First relevant rank |",
        "| --- | --- | --- | --- | ---: | --- | --- | --- | ---: |",
    ]
    for row in analysis_rows:
        rank = "-" if row["first_relevant_rank"] is None else str(row["first_relevant_rank"])
        lines.append(
            f"| {row['case_id']} | {row['language']} | {row['topic']} | {row['failure_signal']} | "
            f"{row['missed_fact_checks']} / {row['fact_checks']} | {row['category']} | "
            f"{row['expected_sections']} | {row['citation_sections'] or '-'} | {rank} |"
        )

    args.markdown_output.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {args.markdown_output}")
    print(f"wrote {args.csv_output}")


if __name__ == "__main__":
    main()
