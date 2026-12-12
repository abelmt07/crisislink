"""Read models and helpers for the API, built only from the existing db_sql and db_nosql functions."""
from __future__ import annotations

import logging
import time
from collections import defaultdict
from datetime import datetime
from decimal import Decimal

from bson import ObjectId

import db_nosql
import db_sql
from utils import new_event_id

log = logging.getLogger("crisislink.api")
ACTIVE_REQUEST_STATUSES = ("OPEN", "PARTIAL")


def clean(value):
    """Make SQL and Mongo values JSON-safe: ObjectId to str, Decimal to float, datetime to ISO text."""
    if isinstance(value, dict):
        return {str(k): clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean(v) for v in value]
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def audit(entity_type, entity_id, action, actor_org_id, actor_name, details, zone) -> bool:
    """Write one audit event to MongoDB. A failed write is logged and reported, never raised."""
    event = {
        "event_id": new_event_id(),
        "entity_type": entity_type,
        "entity_id": entity_id,
        "action": action,
        "actor_org_id": actor_org_id,
        "actor_name": actor_name,
        "details": details,
        "timestamp": datetime.now(),
        "zone": zone,
    }
    try:
        db_nosql.insert_event(event)
        return True
    except Exception:  # noqa: BLE001
        log.exception("Audit event failed")
        return False


def probe() -> dict:
    """Time one cheap call to each database."""
    out = {}
    checks = (("mysql", db_sql.get_situation_report, ()), ("mongo", db_nosql.get_recent_events, (1,)))
    for key, fn, args in checks:
        started = time.perf_counter()
        try:
            fn(*args)
            out[key] = {"ok": True, "ms": round((time.perf_counter() - started) * 1000)}
        except Exception:  # noqa: BLE001
            out[key] = {"ok": False, "ms": None}
    return out


def shortages(requests: list, matches: list, supplies: list) -> list:
    """Need, supply on hand and gap per resource type. Rejected matches don't count as allocated."""
    allocated = defaultdict(int)
    for m in matches:
        if m["match_status"] != "REJECTED":
            allocated[m["request_id"]] += int(m["matched_qty"])
    need, have = defaultdict(int), defaultdict(int)
    for r in requests:
        if r["status"] in ACTIVE_REQUEST_STATUSES:
            need[r["resource_type"]] += max(int(r["quantity"]) - allocated[r["request_id"]], 0)
    for s in supplies:
        if s["status"] == "AVAILABLE" and int(s["quantity"]) > 0:
            have[s["resource_type"]] += int(s["quantity"])
    rows = [{"resource_type": t, "need": need[t], "have": have[t], "gap": max(need[t] - have[t], 0)}
            for t in sorted(set(need) | set(have))]
    return sorted(rows, key=lambda row: -row["gap"])


def grid_cells(requests: list, matches: list, supplies: list) -> list:
    """Per zone and resource type: units still needed and units available. Feeds the heat map."""
    allocated = defaultdict(int)
    for m in matches:
        if m["match_status"] != "REJECTED":
            allocated[m["request_id"]] += int(m["matched_qty"])
    need, have = defaultdict(int), defaultdict(int)
    for r in requests:
        if r["status"] in ACTIVE_REQUEST_STATUSES:
            left = max(int(r["quantity"]) - allocated[r["request_id"]], 0)
            need[(r["zone"], r["resource_type"])] += left
    for s in supplies:
        if s["status"] == "AVAILABLE" and int(s["quantity"]) > 0:
            have[(s["zone"], s["resource_type"])] += int(s["quantity"])
    cells = []
    for zone, rtype in sorted(set(need) | set(have)):
        n, h = need[(zone, rtype)], have[(zone, rtype)]
        cells.append({"zone": zone, "resource_type": rtype, "need": n, "have": h, "gap": max(n - h, 0)})
    return cells


def command_snapshot() -> dict:
    """Everything the Command page needs, in one response."""
    situation = db_sql.get_situation_report()
    requests = db_sql.get_all_requests()
    supplies = db_sql.get_all_supplies()
    matches = db_sql.get_all_matches()
    return {
        "totals": {
            "open_requests": sum(int(z["open_requests"] or 0) for z in situation),
            "critical_requests": sum(int(z["critical_requests"] or 0) for z in situation),
            "active_matches": sum(int(z["active_matches"] or 0) for z in situation),
            "matched_qty": sum(int(z["total_matched_qty"] or 0) for z in situation),
        },
        "zones": situation,
        "fulfilment": db_sql.get_zone_summary(),
        "queue": db_sql.get_unmet_requests()[:12],
        "shortages": shortages(requests, matches, supplies),
        "grid": grid_cells(requests, matches, supplies),
        "events": db_nosql.get_recent_events(12),
    }
