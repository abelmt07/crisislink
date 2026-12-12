"""
recompute_hybrid.py: scores hybrid urgency from a saved model-mode run, without calling the model.

Hybrid differs from model mode only in urgency. Where the rule finds an urgency word, the rule wins;
otherwise the model's answer stands. The model answers at temperature 0, so the saved model-mode
answers are the answers hybrid would get. This lets each rule version be scored in seconds.

    python eval/recompute_hybrid.py                      # uses the model-mode file in eval/
    python eval/recompute_hybrid.py path/to/model.json   # or point it at another saved run
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api import intake  # noqa: E402

DEFAULT = ROOT / "eval" / "results-ollama-qwen2.5-7b-model-v2.json"
OTHER_FIELDS = ["resource_type", "quantity", "zone"]


def hybrid_urgency(row: dict, rule) -> str | None:
    clean = intake.without_instructions(row["text"])
    found = rule(clean)
    return found if found is not None else row["got"]["urgency"]


def score(rows: list[dict], rule) -> tuple[int, int, list[int]]:
    """Urgency correct, all four correct, and the row numbers whose urgency changed from model mode."""
    urgency_right = all_right = 0
    changed = []
    for index, row in enumerate(rows, 1):
        got_urgency = hybrid_urgency(row, rule)
        urgency_ok = got_urgency == row["expected"]["urgency"]
        urgency_right += urgency_ok
        fields_ok = all(row["expected"][f] == row["got"][f] for f in OTHER_FIELDS)
        all_right += urgency_ok and fields_ok
        if got_urgency != row["got"]["urgency"]:
            changed.append(index)
    return urgency_right, all_right, changed


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT
    rows = json.loads(path.read_text(encoding="utf-8"))["rows"]
    total = len(rows)

    model_urgency = sum(row["got"]["urgency"] == row["expected"]["urgency"] for row in rows)
    model_all = sum(
        row["got"]["urgency"] == row["expected"]["urgency"]
        and all(row["expected"][f] == row["got"][f] for f in OTHER_FIELDS)
        for row in rows
    )
    v1_urgency, v1_all, v1_changed = score(rows, intake.keyword_urgency_v1)
    v2_urgency, v2_all, v2_changed = score(rows, intake.keyword_urgency)

    print(f"Source: {path.name}  ({total} reports)\n")
    print(f"{'Mode':<28}{'Urgency':>12}{'All four':>12}")
    for label, urgency_right, all_right in (
        ("Model only", model_urgency, model_all),
        ("Hybrid, rule v1", v1_urgency, v1_all),
        ("Hybrid, rule v2", v2_urgency, v2_all),
    ):
        print(f"{label:<28}{urgency_right:>5}/{total} {100 * urgency_right / total:5.1f}%"
              f"{all_right:>5}/{total} {100 * all_right / total:5.1f}%")

    print(f"\nRows where rule v2 changes the model's urgency: {v2_changed}")
    print(f"Rows where rule v1 changes it:                  {v1_changed}")


if __name__ == "__main__":
    main()
