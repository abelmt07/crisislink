export type Urgency = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type ZoneSituation = {
  zone: string;
  open_requests: number;
  critical_requests: number;
  active_matches: number;
  total_matched_qty: number;
};

export type Fulfilment = {
  zone: string;
  total_requests: number;
  total_requested_qty: number;
  total_matches: number;
  total_matched_qty: number;
  fulfillment_pct: number;
};

export type QueueItem = {
  request_id: number;
  resource_name: string;
  quantity: number;
  unmet_qty?: number;
  urgency: Urgency;
  org_name: string;
  zone: string;
  created_at: string;
};

export type Shortage = {
  resource_type: string;
  need: number;
  have: number;
  gap: number;
};

export type GridCell = {
  zone: string;
  resource_type: string;
  need: number;
  have: number;
  gap: number;
};

export type AuditEvent = {
  event_id: string;
  entity_type: string;
  entity_id: number | string;
  action: string;
  actor_name: string;
  zone: string;
  timestamp: string;
  details?: Record<string, unknown>;
};

export type CommandSnapshot = {
  totals: {
    open_requests: number;
    critical_requests: number;
    active_matches: number;
    matched_qty: number;
  };
  zones: ZoneSituation[];
  fulfilment: Fulfilment[];
  queue: QueueItem[];
  shortages: Shortage[];
  grid: GridCell[];
  events: AuditEvent[];
};

export type Probe = { ok: boolean; ms: number | null };
export type Health = { mysql: Probe; mongo: Probe };

export type MatchStatus = "PENDING" | "CONFIRMED" | "DISPATCHED" | "COMPLETED" | "REJECTED";

export type Match = {
  match_id: number;
  request_id: number;
  requested_item: string;
  requested_qty: number;
  urgency: Urgency;
  requesting_org: string;
  request_zone: string;
  supply_id: number;
  supplied_item: string;
  available_qty: number;
  supplying_org: string;
  supply_zone: string;
  matched_qty: number;
  match_score: number;
  match_status: MatchStatus;
};

/** One organisation as the pickers need it. */
export type OrgOption = { org_id: number; org_name: string; zone: string };

export type CreatedResponse = { id: number; audit_saved: boolean };

/** Fields proposed from a free-text message. Every value is a suggestion until a person saves it. */
export type IntakeDraft = {
  resource_type: string | null;
  resource_name: string | null;
  quantity: number | null;
  unit: string | null;
  urgency: Urgency | null;
  zone: string | null;
  description: string | null;
};

export type ActionResult = {
  match_id: number;
  from: MatchStatus;
  to: MatchStatus;
  request_status: string;
  shortfall_qty: number;
};
