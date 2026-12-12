"""CrisisLink API: a thin HTTP layer over the existing db_sql and db_nosql modules."""
from __future__ import annotations

import logging
import os
from typing import Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

import db_nosql
import db_sql
from api import intake, services
from models import Organization, Request, Supply
from utils import (setup_logging, validate_email, validate_enum,
                   validate_phone)

setup_logging()
log = logging.getLogger("crisislink.api")

ORG_TYPES = ["NGO", "GOVT", "VOLUNTEER", "HOSPITAL", "CORPORATE"]
RESOURCE_TYPES = ["FOOD", "MEDICINE", "WATER", "SHELTER", "CLOTHING", "EQUIPMENT", "OTHER"]
URGENCY_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]

app = FastAPI(title="CrisisLink API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)


def writes_enabled() -> None:
    """Set CRISISLINK_WRITE_ENABLED=false on a public deployment to make it read-only."""
    if os.getenv("CRISISLINK_WRITE_ENABLED", "true").lower() != "true":
        raise HTTPException(403, "This copy of CrisisLink is read-only.")


def run(fn, *args, **kwargs):
    """Call a backend function and translate its errors into HTTP responses."""
    try:
        return services.clean(fn(*args, **kwargs))
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        log.exception("%s failed", getattr(fn, "__name__", "call"))
        raise HTTPException(503, "The database is unavailable. Check that it is running, then retry.") from exc


# ---------------------------------------------------------------------------
# Request models. Validation messages here are what the frontend shows.
# ---------------------------------------------------------------------------
class ActionIn(BaseModel):
    action: Literal["confirm", "dispatch", "deliver", "reject"]
    actor: str = Field("Coordinator", min_length=1, max_length=60)
    received_qty: Optional[int] = Field(None, ge=1)


class OrgIn(BaseModel):
    org_name: str = Field(..., min_length=1, max_length=150)
    org_type: str
    contact_person: str = Field(..., min_length=1, max_length=100)
    contact_phone: str
    contact_email: str = Field(..., max_length=100)
    zone: str = Field(..., min_length=1, max_length=50)

    @field_validator("org_type")
    @classmethod
    def _type(cls, v: str) -> str:
        if not validate_enum(v, ORG_TYPES):
            raise ValueError("Choose an organisation type.")
        return v

    @field_validator("contact_phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        if not validate_phone(v):
            raise ValueError("Phone must be exactly 10 digits.")
        return v

    @field_validator("contact_email")
    @classmethod
    def _email(cls, v: str) -> str:
        if not validate_email(v):
            raise ValueError("Enter a valid email address.")
        return v


class RequestIn(BaseModel):
    org_id: int
    resource_type: str
    resource_name: str = Field(..., min_length=1, max_length=200)
    quantity: int = Field(..., ge=1)
    unit: str = Field("units", max_length=20)
    urgency: str
    zone: str = Field(..., min_length=1, max_length=50)
    description: str = Field("", max_length=2000)

    @field_validator("resource_type")
    @classmethod
    def _rtype(cls, v: str) -> str:
        if not validate_enum(v, RESOURCE_TYPES):
            raise ValueError("Choose a resource type.")
        return v

    @field_validator("urgency")
    @classmethod
    def _urgency(cls, v: str) -> str:
        if not validate_enum(v, URGENCY_LEVELS):
            raise ValueError("Choose an urgency level.")
        return v


class SupplyIn(BaseModel):
    org_id: int
    resource_type: str
    resource_name: str = Field(..., min_length=1, max_length=200)
    quantity: int = Field(..., ge=1)
    unit: str = Field("units", max_length=20)
    zone: str = Field(..., min_length=1, max_length=50)

    @field_validator("resource_type")
    @classmethod
    def _rtype(cls, v: str) -> str:
        if not validate_enum(v, RESOURCE_TYPES):
            raise ValueError("Choose a resource type.")
        return v


def _org_name(org_id: int) -> str:
    org = next((o for o in run(db_sql.get_all_organizations) if o["org_id"] == org_id), None)
    if org is None:
        raise HTTPException(404, "That organisation does not exist.")
    return org["org_name"]


# ---------------------------------------------------------------------------
# Read endpoints
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health() -> dict:
    return services.probe()


@app.get("/api/command")
def command() -> dict:
    return run(services.command_snapshot)


@app.get("/api/organizations")
def organizations() -> list:
    return run(db_sql.get_all_organizations)


@app.get("/api/matches")
def matches() -> list:
    return run(db_sql.get_all_matches)


@app.get("/api/queue")
def queue() -> list:
    """Every open request that still lacks stock, most urgent first. The Command page shows only the top few."""
    return run(db_sql.get_unmet_requests)


@app.get("/api/reports/{name}")
def report(name: str) -> list:
    reports = {"matches": db_sql.get_all_matches,
               "zone-summary": db_sql.get_zone_summary,
               "unmet": db_sql.get_unmet_requests}
    if name not in reports:
        raise HTTPException(404, "Unknown report.")
    return run(reports[name])


@app.get("/api/mongo/zones")
def mongo_zones() -> list:
    return run(db_nosql.get_field_reports_by_zone)


@app.get("/api/mongo/critical")
def mongo_critical() -> list:
    return run(db_nosql.get_critical_reports_with_events)


@app.get("/api/audit")
def audit_feed(limit: int = Query(20, ge=1, le=200)) -> list:
    return run(db_nosql.get_recent_events, limit)


@app.get("/api/tables/{name}")
def table(name: str, limit: int = Query(200, ge=1, le=1000)) -> dict:
    tables = {"requests": db_sql.get_all_requests, "supplies": db_sql.get_all_supplies,
              "matches": db_sql.get_all_matches, "organizations": db_sql.get_all_organizations}
    if name not in tables:
        raise HTTPException(404, "Unknown table.")
    rows = run(tables[name])
    return {"total": len(rows), "rows": rows[:limit]}


# ---------------------------------------------------------------------------
# Write endpoints. Each one writes an audit event, as the Streamlit app did.
# ---------------------------------------------------------------------------
@app.post("/api/organizations", status_code=201, dependencies=[Depends(writes_enabled)])
def create_organization(body: OrgIn) -> dict:
    org = Organization(None, body.org_name.strip(), body.org_type, body.contact_person.strip(),
                       body.contact_phone, body.contact_email.strip(), body.zone.strip())
    org_id = run(db_sql.insert_organization, org)
    audited = services.audit("ORG", org_id, "CREATED", org_id, org.org_name,
                             {"org_type": body.org_type}, org.zone)
    return {"id": org_id, "audit_saved": audited}


@app.post("/api/requests", status_code=201, dependencies=[Depends(writes_enabled)])
def create_request(body: RequestIn) -> dict:
    name = _org_name(body.org_id)
    req = Request(None, body.org_id, body.resource_type, body.resource_name.strip(), body.quantity,
                  body.unit.strip() or "units", body.urgency, body.zone.strip(), "OPEN", body.description.strip())
    req_id = run(db_sql.insert_request, req)
    audited = services.audit("REQUEST", req_id, "CREATED", body.org_id, name,
                             {"resource_name": req.resource_name, "quantity": body.quantity,
                              "urgency": body.urgency}, req.zone)
    return {"id": req_id, "audit_saved": audited}


@app.post("/api/supplies", status_code=201, dependencies=[Depends(writes_enabled)])
def create_supply(body: SupplyIn) -> dict:
    name = _org_name(body.org_id)
    sup = Supply(None, body.org_id, body.resource_type, body.resource_name.strip(), body.quantity,
                 body.unit.strip() or "units", body.zone.strip())
    sup_id = run(db_sql.insert_supply, sup)
    audited = services.audit("SUPPLY", sup_id, "CREATED", body.org_id, name,
                             {"resource_name": sup.resource_name, "quantity": body.quantity}, sup.zone)
    return {"id": sup_id, "audit_saved": audited}


@app.post("/api/matches/{match_id}/action", dependencies=[Depends(writes_enabled)])
def match_action(match_id: int, body: ActionIn) -> dict:
    if body.action == "deliver" and body.received_qty is None:
        raise HTTPException(422, "Enter the quantity that arrived before marking delivered.")
    return run(db_sql.advance_match, match_id, body.action, body.actor, received_qty=body.received_qty)


class IntakeIn(BaseModel):
    text: str = Field(..., min_length=3, max_length=1000)


@app.post("/api/intake/extract", dependencies=[Depends(writes_enabled)])
def intake_extract(body: IntakeIn) -> dict:
    """Proposes request fields from one message. Saves nothing; the person checks the result."""
    zones = sorted({org["zone"] for org in run(db_sql.get_all_organizations)})
    try:
        return intake.extract_fields(body.text, zones)
    except intake.IntakeUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    except intake.IntakeUnreadable as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/auto-match", dependencies=[Depends(writes_enabled)])
def auto_match() -> dict:
    """Runs the procedure and returns only the new matches, so the UI can animate them in."""
    before = {m["match_id"] for m in run(db_sql.get_all_matches)}
    run(db_sql.run_auto_match)
    new = [m for m in run(db_sql.get_all_matches) if m["match_id"] not in before]
    return {"created": len(new), "matches": new}
