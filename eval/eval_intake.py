"""
eval_intake.py: measures the intake reader against 50 hand-labelled messages.

Run from the project root, with the venv active:

    python eval/eval_intake.py

To compare urgency modes, change INTAKE_URGENCY_MODE in .env (model or hybrid) and run again.
Each run saves its own file, named for provider, model, urgency mode and prompt version, so the
runs can be compared later without overwriting each other.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api import intake  # noqa: E402

ZONES = ["Zone-A", "Zone-B", "Zone-C"]
FIELDS = ["resource_type", "quantity", "urgency", "zone"]


def same(expected, got) -> bool:
    if isinstance(expected, str) and isinstance(got, str):
        return expected.strip().upper() == got.strip().upper()
    return expected == got


def results_name(source: Path) -> str:
    model = re.sub(r"[^a-z0-9.]+", "-", intake.model_name().lower()).strip("-")
    stem = "" if source.name == "intake_messages.jsonl" else f"-{source.stem}"
    return f"results-{intake.PROVIDER}-{model}-{intake.URGENCY_MODE}-{intake.PROMPT_VERSION}{stem}.json"


def main() -> None:
    parser = argparse.ArgumentParser(description="Score the intake reader against a labelled file.")
    parser.add_argument(
        "messages",
        nargs="?",
        default=str(ROOT / "eval" / "intake_messages.jsonl"),
        help="a .jsonl file of labelled reports (default: the original 50)",
    )
    args = parser.parse_args()
    source = Path(args.messages)
    cases = [
        json.loads(line)
        for line in source.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    print(f"Labelled file: {source.name} ({len(cases)} reports)")
    correct = {field: 0 for field in FIELDS}
    all_right = 0
    baseline_right = 0
    baseline_v2_right = 0
    quantities_dropped = 0
    failures = 0
    misses: list[dict] = []
    rows: list[dict] = []

    print(
        f"Reading {len(cases)} messages with {intake.PROVIDER} ({intake.model_name()}), "
        f"urgency mode '{intake.URGENCY_MODE}', prompt {intake.PROMPT_VERSION}...\n"
    )
    started = time.perf_counter()
    for index, case in enumerate(cases, 1):
        try:
            got = intake.extract_fields(case["text"], ZONES)
        except (intake.IntakeUnavailable, intake.IntakeUnreadable) as exc:
            failures += 1
            got = {field: None for field in FIELDS}
            got["quantity_dropped"] = False
            raw = getattr(exc, "raw", "")
            misses.append({"text": case["text"], "problem": str(exc), "raw": raw})
            print(f"  FAILED reply on: {case['text'][:70]}")
            print(f"      model wrote: {raw[:300]!r}")

        quantities_dropped += bool(got.get("quantity_dropped"))
        row_right = True
        for field in FIELDS:
            if same(case[field], got.get(field)):
                correct[field] += 1
            else:
                row_right = False
                misses.append({"text": case["text"], "field": field,
                               "expected": case[field], "got": got.get(field)})
        all_right += row_right
        baseline_right += intake.keyword_urgency_v1(case["text"]) == case["urgency"]
        baseline_v2_right += intake.keyword_urgency(case["text"]) == case["urgency"]
        rows.append({
            "text": case["text"],
            "expected": {f: case[f] for f in FIELDS},
            "got": {f: got.get(f) for f in FIELDS},
            "quantity_dropped": bool(got.get("quantity_dropped")),
            "urgency_source": got.get("urgency_source"),
            "correct": row_right,
        })
        print(f"  {index:2d}/{len(cases)} {'ok ' if row_right else 'MISS'}")

    total = len(cases)
    print("\nAccuracy by field")
    for field in FIELDS:
        print(f"  {field:<14} {correct[field]:>2}/{total}  {100 * correct[field] / total:5.1f}%")
    print(f"  {'all four':<14} {all_right:>2}/{total}  {100 * all_right / total:5.1f}%")
    print(f"\nUrgency, keyword rule v1 (published baseline): {baseline_right}/{total}  {100 * baseline_right / total:5.1f}%")
    print(f"Urgency, keyword rule v2 (after fixes):        {baseline_v2_right}/{total}  {100 * baseline_v2_right / total:5.1f}%")
    print(f"Quantities removed by the guard (not written in the message): {quantities_dropped}")
    print(f"Replies that failed or could not be trusted: {failures}")
    print(f"Time: {time.perf_counter() - started:.1f} s for {total} messages")

    shown = [miss for miss in misses if "field" in miss][:15]
    if shown:
        print("\nFirst misses")
        for miss in shown:
            print(f"  [{miss['field']}] expected {miss['expected']!r}, got {miss['got']!r}")
            print(f"      {miss['text']}")

    out = ROOT / "eval" / results_name(source)
    out.write_text(
        json.dumps(
            {
                "provider": intake.PROVIDER,
                "model": intake.model_name(),
                "urgency_mode": intake.URGENCY_MODE,
                "prompt_version": intake.PROMPT_VERSION,
                "source": source.name,
                "messages": total,
                "field_accuracy": {f: correct[f] / total for f in FIELDS},
                "all_four_accuracy": all_right / total,
                "urgency_rule_v1_accuracy": baseline_right / total,
                "urgency_rule_v2_accuracy": baseline_v2_right / total,
                "quantities_dropped": quantities_dropped,
                "failures": failures,
                "rows": rows,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"\nFull results written to eval/{out.name}")


if __name__ == "__main__":
    main()
