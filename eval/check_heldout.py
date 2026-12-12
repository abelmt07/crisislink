import json, re, sys
from pathlib import Path

path = Path(sys.argv[1] if len(sys.argv) > 1 else "eval/heldout_v4.jsonl")
RESOURCES = {"FOOD", "MEDICINE", "WATER", "SHELTER", "CLOTHING", "EQUIPMENT", "OTHER", None}
URGENCY = {"LOW", "MEDIUM", "HIGH", "CRITICAL", None}
ZONES = {"Zone-A", "Zone-B", "Zone-C", None}
ASAP = re.compile(r"\b(asap|as soon as possible)\b", re.I)
# Words that count as timing under the guide. "this morning" and "earlier today" count as
# "a problem that has been going on since earlier today".
TIMING = re.compile(
    r"\b(urgent|urgently|asap|critical|emergency|now|immediately|right now|today|tonight|tomorrow|"
    r"soon|shortly|badly|running (out|low)|getting worse|can'?t wait|since|last night|yesterday|"
    r"this morning|earlier today|this week|next week|within|sometime|medium|high priority|"
    r"low priority|not urgent|no rush|when possible|when you can|whenever|flexible|for now|dying|trapped)\b",
    re.I,
)
# "now" is checked separately: it counts only as a timing word when it is not describing the present.
PRESENT_NOW = re.compile(r"\b(collecting|resting|working|waiting|being|still)\b.{0,20}\bnow\b|\bnow\b.{0,3}$", re.I)

problems, warnings, count = [], [], 0
for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
    if not line.strip():
        continue
    try:
        r = json.loads(line)
    except json.JSONDecodeError as e:
        problems.append(f"line {n}: not valid JSON ({e.msg})")
        continue
    count += 1
    if set(r) != {"text", "resource_type", "quantity", "urgency", "zone"}:
        problems.append(f"line {n}: wrong or missing keys")
        continue
    t = r["text"]
    if r["resource_type"] not in RESOURCES:
        problems.append(f"line {n}: resource_type {r['resource_type']!r} is not in the list")
    if r["urgency"] not in URGENCY:
        problems.append(f"line {n}: urgency {r['urgency']!r} is not in the list")
    if r["zone"] not in ZONES:
        problems.append(f"line {n}: zone {r['zone']!r} is not Zone-A, Zone-B, Zone-C or null")
    if r["zone"]:
        letter = r["zone"][-1]
        # Accepts 'Zone-C', 'zone c', 'in C' or a bare capital C. The bare letter must be capitalised,
        # so the article 'a' is not counted as Zone-A.
        named = re.search(rf"zone\s*-?\s*{letter}\b|\bin\s+{letter}\b|(?-i:\b{letter}\b)", t, re.I)
        if not named:
            problems.append(f"line {n}: labelled {r['zone']} but the text never names it")
    if r["quantity"] is not None and not isinstance(r["quantity"], int):
        problems.append(f"line {n}: quantity must be a whole number or null")
    if ASAP.search(t) and r["urgency"] != "CRITICAL":
        problems.append(f"line {n}: text says asap but urgency is {r['urgency']}")
    has_timing = bool(TIMING.search(t))
    if r["urgency"] is not None and not has_timing:
        problems.append(f"line {n}: urgency {r['urgency']} but the text has no listed timing word")
    if r["urgency"] is None and has_timing and not PRESENT_NOW.search(t):
        warnings.append(f"line {n}: no urgency, but the text has a timing word. Check the guide.")

print(f"{count} reports checked, expected 50")
for p in problems:
    print("PROBLEM:", p)
for w in warnings:
    print("WARNING:", w)
if not problems and not warnings:
    print("No problems found.")
