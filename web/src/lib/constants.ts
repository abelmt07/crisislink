import type { Urgency } from "./types";

export const RESOURCE_TYPES = ["FOOD", "MEDICINE", "WATER", "SHELTER", "CLOTHING", "EQUIPMENT", "OTHER"] as const;

export const URGENCY_LEVELS: Urgency[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

export const ORG_TYPES = ["NGO", "GOVT", "VOLUNTEER", "HOSPITAL", "CORPORATE"] as const;
