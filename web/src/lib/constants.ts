import type { Urgency } from "./types";

export const URGENCY_LEVELS: Urgency[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

export const RESOURCE_TYPES = [
  "FOOD",
  "WATER",
  "MEDICAL",
  "SHELTER",
  "POWER",
  "COMMS",
  "HYGIENE",
] as const;

export const ORG_TYPES = [
  "NGO",
  "GOVERNMENT",
  "HOSPITAL",
  "LOGISTICS",
  "COMMUNITY",
] as const;
