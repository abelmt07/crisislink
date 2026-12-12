"""
app.py : CrisisLink Command Center (Streamlit front end)

Design read: investor-facing disaster-response operations console, dark radar
language with restrained neo-brutalist details (hard offset shadows on primary
actions, uppercase wide-tracked headings, monospace data). No official design
system fits this brief, so the look is native CSS layered over Streamlit.
Dials: DESIGN_VARIANCE 5, MOTION_INTENSITY 5, VISUAL_DENSITY 3.

This file only IMPORTS from the existing backend (db_sql, db_nosql, models,
utils). It never edits those files and contains no SQL.

Run:   streamlit run app.py
Needs: pip install streamlit
"""

from __future__ import annotations

import json
import logging
import math
import re
import time
from datetime import datetime
from decimal import Decimal
from html import escape
from urllib.parse import quote

import streamlit as st
import streamlit.components.v1 as components

import db_nosql
import db_sql
from models import Organization, Request, Supply
from utils import (
    new_event_id,
    setup_logging,
    validate_email,
    validate_enum,
    validate_phone,
    validate_positive_int,
)

# ---------------------------------------------------------------------------
# Page setup (must be the first Streamlit call)
# ---------------------------------------------------------------------------
st.set_page_config(
    page_title="CrisisLink Command Center",
    page_icon=":material/radar:",
    layout="wide",
    initial_sidebar_state="expanded",
)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
RESOURCE_TYPES = ["FOOD", "MEDICINE", "WATER", "SHELTER", "CLOTHING", "EQUIPMENT", "OTHER"]
URGENCY_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]
URGENCY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}
ORG_TYPES = ["NGO", "GOVT", "VOLUNTEER", "HOSPITAL", "CORPORATE"]

# Navigation: key -> (label, material icon name)
PAGES = {
    "dashboard": ("Live Dashboard", "monitoring"),
    "add": ("Add Data", "add_circle"),
    "match": ("Run Auto-Match", "bolt"),
    "flow": ("Match Workflow", "conversion_path"),
    "sql": ("SQL Reports", "database"),
    "mongo": ("MongoDB Logs", "data_object"),
    "tables": ("Browse Tables", "table_view"),
}

SQL_REPORTS = {
    "Match Report (JOIN)": (db_sql.get_all_matches, "Joins matches, requests, supplies and both organizations"),
    "Zone Summary (GROUP BY)": (db_sql.get_zone_summary, "Requested against committed quantity, grouped by zone"),
    "Unmet Requests (Sub-query)": (db_sql.get_unmet_requests, "Requests still short of stock, most urgent first"),
}

MONGO_VIEWS = [
    "Field Reports by Zone (Aggregation)",
    "Critical Reports with Events (Lookup)",
    "Recent System Events",
]

# Browse Tables page: each entry uses ONLY a public function from the existing backend.
# No SQL is written in app.py and no private helpers are called.
BROWSE_SOURCES = {
    "requests (all columns)": db_sql.get_all_requests,
    "supplies (all columns)": db_sql.get_all_supplies,
    "matches (joined report)": db_sql.get_all_matches,
    "organizations (active, summary)": db_sql.get_all_organizations,
}
ROW_LIMITS = [50, 200, 1000]

ENTITY_COLORS = {
    "REQUEST": "#FF4B4B",
    "SUPPLY": "#66BB6A",
    "MATCH": "#3FE0D0",
    "ORG": "#9AAAB7",
}


# ---------------------------------------------------------------------------
# Background art (generated once): radar rings + faint topographic contours,
# and a fine grain layer. Both are decorative and sit behind all content.
# ---------------------------------------------------------------------------
def _radar_background() -> str:
    """SVG data URI: concentric range rings, tick ring and map-like contours."""
    w, h = 1900, 1200
    teal = "rgb(63,224,208)"
    slate = "rgb(130,170,200)"
    out = [f"<svg xmlns='http://www.w3.org/2000/svg' width='{w}' height='{h}' "
           f"viewBox='0 0 {w} {h}' fill='none'>"]

    # Range rings, centred upper right
    cx, cy = 1420, 330
    for i, r in enumerate(range(120, 840, 120)):
        out.append(f"<circle cx='{cx}' cy='{cy}' r='{r}' stroke='{teal}' "
                   f"stroke-opacity='{max(0.05, 0.17 - i * 0.02):.3f}' stroke-width='1'/>")
    # Tick ring
    r_out = 840
    for deg in range(0, 360, 6):
        a = math.radians(deg)
        ln = 14 if deg % 30 == 0 else 6
        x1, y1 = cx + r_out * math.cos(a), cy + r_out * math.sin(a)
        x2, y2 = cx + (r_out - ln) * math.cos(a), cy + (r_out - ln) * math.sin(a)
        out.append(f"<line x1='{x1:.1f}' y1='{y1:.1f}' x2='{x2:.1f}' y2='{y2:.1f}' "
                   f"stroke='{teal}' stroke-opacity='0.12' stroke-width='1'/>")

    # Topographic contours, lower left. Wobbly closed curves, deterministic.
    tx, ty = 330, 860
    for i in range(11):
        base = 70 + i * 48
        p1, p2, p3 = i * 0.7, i * 1.3 + 1.0, i * 0.4 + 2.2
        pts = []
        for k in range(121):
            t = 2 * math.pi * k / 120
            rr = base * (1 + 0.10 * math.sin(2 * t + p1) + 0.06 * math.sin(3 * t + p2)
                         + 0.035 * math.sin(5 * t + p3))
            pts.append(f"{tx + rr * 1.25 * math.cos(t):.1f},{ty + rr * 0.9 * math.sin(t):.1f}")
        out.append(f"<polyline points='{' '.join(pts)}' stroke='{slate}' "
                   f"stroke-opacity='{max(0.04, 0.12 - i * 0.007):.3f}' stroke-width='1'/>")

    out.append("</svg>")
    return "data:image/svg+xml," + quote("".join(out))


def _grain_background() -> str:
    """SVG data URI: monochrome fractal noise tile."""
    svg = ("<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'>"
           "<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' "
           "numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>"
           "</filter><rect width='100%' height='100%' filter='url(#n)'/></svg>")
    return "data:image/svg+xml," + quote(svg)

# ---------------------------------------------------------------------------
# Global stylesheet: night operations floor
# Type: Geist (text) and Geist Mono (numbers). Sentence case, no uppercase labels.
# Accent: teal, used only for actions and the active page. Status colours are for urgency only.
# Radius: 6px controls and cards, 10px panels and dialogs, full pill for status chips.
# Motion: answers a change only. No ambient loops. Off under reduced motion.
# ---------------------------------------------------------------------------
CSS = r"""
@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400..700&family=Geist+Mono:wght@400..500&display=swap');

:root {
  --bg: #0B1014;
  --s1: #0F171D;
  --s2: #121C24;
  --s3: #18242E;
  --line: #24313C;
  --line-strong: #34444F;
  --ink: #05080B;
  --t1: #E6ECF0;
  --t2: #A6B3BD;
  --t3: #7A8B97;
  --accent: #3FE0D0;
  --accent-hover: #6AEBDD;
  --accent-soft: rgba(63, 224, 208, .10);
  --accent-line: rgba(63, 224, 208, .45);
  --focus: #7FF3E6;
  --critical: #F0524F;
  --high: #F59E42;
  --medium: #E9D44C;
  --low: #6CC27A;
  --r: 6px;
  --r-lg: 10px;
  --f-sans: 'Geist', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --f-mono: 'Geist Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace;
  --ease: cubic-bezier(.2, .7, .2, 1);
}

html, body, .stApp { background: var(--bg) !important; }
.stApp { color: var(--t1); font-family: var(--f-sans); }
.stApp *:not(.ms):not([data-testid="stIconMaterial"]) { font-family: var(--f-sans); }
[data-testid="stAppViewContainer"], [data-testid="stMain"], [data-testid="stHeader"] { background: transparent !important; }
[data-testid="stMainBlockContainer"], .block-container { max-width: 1320px; padding: 36px 40px 56px !important; }
[data-testid="stMainBlockContainer"] > [data-testid="stVerticalBlock"] { gap: 1.75rem; }

#MainMenu, footer, [data-testid="stMainMenu"], [data-testid="stDecoration"],
[data-testid="stToolbar"], [data-testid="stAppDeployButton"], [data-testid="stStatusWidget"] { display: none !important; }
[data-testid="stHeader"] { height: 0; min-height: 0; }

.ms {
  font-family: 'Material Symbols Rounded' !important; font-weight: 400; font-style: normal;
  font-size: 20px; line-height: 1; letter-spacing: normal; text-transform: none;
  display: inline-block; white-space: nowrap; direction: ltr;
  font-feature-settings: 'liga'; -webkit-font-feature-settings: 'liga';
  font-variation-settings: 'FILL' 0, 'wght' 300, 'GRAD' 0, 'opsz' 24; user-select: none;
}

/* Type scale: 12 / 13 / 14 / 15 / 16 / 18 / 30 / 40 */
.disp { font-family: var(--f-sans) !important; text-transform: none; }
.mono { font-family: var(--f-mono) !important; font-variant-numeric: tabular-nums; }
.lbl { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--t2); }
.page-head { display: flex; flex-direction: column; gap: 6px; }
.h1 { font-size: 30px; line-height: 38px; font-weight: 600; letter-spacing: -.02em; color: var(--t1); margin: 0; }
.h1-sub { font-size: 15px; line-height: 24px; color: var(--t2); max-width: 60ch; margin: 0; }
.h2 { font-size: 18px; line-height: 26px; font-weight: 600; letter-spacing: -.01em; color: var(--t1); margin: 0; }
.h3 { font-size: 16px; line-height: 24px; font-weight: 600; color: var(--t1); }
.small { font-size: 13px; line-height: 20px; color: var(--t2); }
.muted { color: var(--t3); }

/* Sidebar */
section[data-testid="stSidebar"] {
  background: var(--s1) !important; border-right: 1px solid var(--line);
  width: 248px !important; min-width: 248px !important; max-width: 248px !important;
}
[data-testid="stSidebarHeader"], [data-testid="stSidebarCollapseButton"],
[data-testid="stSidebarCollapsedControl"], [data-testid="stExpandSidebarButton"],
[data-testid="stSidebarResizeHandle"] { display: none !important; }
[data-testid="stSidebarContent"] { padding: 0 !important; }
[data-testid="stSidebarUserContent"] { padding: 24px 14px 20px !important; }
[data-testid="stSidebarUserContent"] > [data-testid="stVerticalBlock"] { min-height: calc(100dvh - 44px); gap: .25rem; }
.st-key-side_bottom { margin-top: auto; }

.brand { display: flex; align-items: center; gap: 12px; padding: 0 8px 20px; }
.brand-mark {
  position: relative; width: 34px; height: 34px; flex: none; border-radius: 50%; overflow: hidden;
  border: 1.5px solid var(--accent-line);
  background: radial-gradient(circle, transparent 0 6px, rgba(63,224,208,.25) 6px 7px, transparent 7px 12px, rgba(63,224,208,.35) 12px 13px, transparent 13px);
}
.bm-sweep { position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 0deg, rgba(63,224,208,0) 0deg, rgba(63,224,208,.32) 60deg, rgba(63,224,208,0) 62deg); }
.bm-blip { position: absolute; left: 22px; top: 9px; width: 4px; height: 4px; border-radius: 50%; background: var(--critical); }
.brand-name { font-size: 16px; font-weight: 600; letter-spacing: -.01em; color: var(--t1); line-height: 1.1; }
.brand-sub { font-size: 12px; color: var(--t3); margin-top: 3px; line-height: 1.3; }

/* Navigation: radio restyled as a menu */
.st-key-nav [data-testid="stWidgetLabel"] { display: none !important; }
.st-key-nav [data-testid="stRadioGroup"] { gap: 2px; }
.st-key-nav [data-testid="stRadioGroup"] > div { width: 100%; }
.st-key-nav [data-testid="stRadioOption"] {
  position: relative; padding: 9px 12px !important; border-radius: var(--r); border: 1px solid transparent;
  transition: background-color .2s var(--ease); cursor: pointer; width: 100%; margin: 0 !important; display: flex; align-items: center;
}
.st-key-nav [data-testid="stRadioOption"] > div > div:first-child:not([data-testid]) { display: none !important; }
.st-key-nav [data-testid="stRadioOption"] p { font-size: 14px; font-weight: 500; color: var(--t2); display: flex; align-items: center; gap: 10px; margin: 0; }
.st-key-nav [data-testid="stRadioOption"]:hover { background: var(--s2); }
.st-key-nav [data-testid="stRadioOption"]:hover p { color: var(--t1); }
.st-key-nav [data-testid="stRadioOption"][data-selected="true"] { background: var(--s3); }
.st-key-nav [data-testid="stRadioOption"][data-selected="true"] p { color: var(--t1); font-weight: 600; }
.st-key-nav [data-testid="stRadioOption"][data-selected="true"]::before {
  content: ""; position: absolute; left: -1px; top: 8px; bottom: 8px; width: 2px; border-radius: 2px; background: var(--accent);
}
.st-key-nav [data-testid="stRadioOption"][data-selected="true"] [data-testid="stIconMaterial"],
.st-key-nav [data-testid="stRadioOption"][data-selected="true"] p span[role="img"] { color: var(--accent); }
.st-key-nav p span[role="img"] { font-size: 19px; color: var(--t3); }

.sys { border-top: 1px solid var(--line); padding: 14px 8px 4px; display: flex; flex-direction: column; gap: 9px; }
.sys-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.sys-name { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--t2); }
.sys-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--low); }
.sys-dot.down { background: var(--critical); }
.sys-ms { font-family: var(--f-mono) !important; font-size: 12px; color: var(--t3); }

.st-key-rail_toggle button { width: 100%; justify-content: center; min-height: 34px; }

/* Buttons: one shape, one accent. Disabled reads as off, never as broken. */
button[data-testid^="stBaseButton"] {
  font-family: var(--f-sans) !important; font-weight: 600; font-size: 14px; letter-spacing: 0; text-transform: none;
  border-radius: var(--r) !important; min-height: 40px; padding: 0 18px;
  transition: background-color .2s var(--ease), border-color .2s var(--ease), transform .12s var(--ease);
}
button[data-testid="stBaseButton-primary"], button[data-testid="stBaseButton-primaryFormSubmit"] {
  background: var(--accent) !important; color: var(--ink) !important; border: 1px solid var(--accent) !important;
}
button[data-testid="stBaseButton-primary"] p, button[data-testid="stBaseButton-primaryFormSubmit"] p { color: var(--ink) !important; }
button[data-testid="stBaseButton-primary"]:hover, button[data-testid="stBaseButton-primaryFormSubmit"]:hover { background: var(--accent-hover) !important; }
button[data-testid="stBaseButton-secondary"], button[data-testid="stBaseButton-secondaryFormSubmit"] {
  background: transparent !important; color: var(--accent) !important; border: 1px solid var(--accent-line) !important;
}
button[data-testid="stBaseButton-secondary"] p, button[data-testid="stBaseButton-secondaryFormSubmit"] p { color: var(--accent) !important; }
button[data-testid="stBaseButton-secondary"]:hover, button[data-testid="stBaseButton-secondaryFormSubmit"]:hover { background: var(--accent-soft) !important; border-color: var(--accent) !important; }
button[data-testid="stBaseButton-tertiary"] { background: transparent !important; color: var(--t2) !important; border: 1px solid transparent !important; min-height: 36px; }
button[data-testid="stBaseButton-tertiary"]:hover { background: var(--s3) !important; color: var(--t1) !important; }
button[data-testid^="stBaseButton"]:active:not(:disabled) { transform: scale(.98); }
button[data-testid^="stBaseButton"]:disabled {
  background: var(--s2) !important; color: var(--t3) !important; border: 1px solid var(--line) !important; cursor: not-allowed;
}
button[data-testid^="stBaseButton"]:disabled p { color: var(--t3) !important; }
button[data-testid^="stBaseButton"]:focus-visible,
[role="radio"]:focus-visible, [role="option"]:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
button[data-testid^="stBaseButton"] [data-testid="stIconMaterial"] { font-size: 18px; }

/* Inputs */
[data-testid="stWidgetLabel"] p, label[data-testid="stWidgetLabel"] {
  font-size: 13px !important; font-weight: 500; color: var(--t2) !important; text-transform: none; letter-spacing: 0;
}
[data-testid="stTextInputRootElement"], [data-testid="stNumberInputContainer"],
[data-testid="stTextAreaRootElement"], [data-testid="stSelectbox"] [role="group"] {
  background-color: var(--s3) !important; border: 1px solid var(--line-strong) !important; border-radius: var(--r) !important;
  min-height: 40px; transition: border-color .2s var(--ease), box-shadow .2s var(--ease);
}
[data-testid="stTextInputField"], [data-testid="stNumberInputField"], [data-testid="stTextAreaRootElement"] textarea,
[data-testid="stSelectbox"] input, [data-testid="stSelectbox"] [role="group"] { color: var(--t1) !important; font-size: 15px; }
[data-testid="stTextInputRootElement"]:focus-within, [data-testid="stNumberInputContainer"]:focus-within,
[data-testid="stTextAreaRootElement"]:focus-within, [data-testid="stSelectbox"] [role="group"]:focus-within {
  border-color: var(--accent) !important; box-shadow: 0 0 0 3px rgba(63,224,208,.16) !important;
}
input::placeholder, textarea::placeholder { color: var(--t3) !important; opacity: 1; }
[data-testid="stNumberInputStepDown"], [data-testid="stNumberInputStepUp"] { display: none !important; }
[data-testid="stForm"] { border: 0 !important; padding: 0 !important; background: transparent !important; }
ul[role="listbox"], [data-testid="stSelectboxVirtualDropdown"] { background: var(--s2) !important; border: 1px solid var(--line-strong); border-radius: var(--r); }
[role="option"] { color: var(--t1); }
[role="option"][aria-selected="true"], [role="option"]:hover, [role="option"][data-focused="true"] { background: var(--accent-soft) !important; }
[data-baseweb="popover"] > div { background: var(--s2) !important; border-radius: var(--r) !important; }

/* Segmented urgency control */
[data-testid="stButtonGroup"] [role="radiogroup"] { display: flex; gap: 0; }
[data-testid="stButtonGroup"] button[role="radio"] {
  min-height: 40px; border-radius: 0 !important; border: 1px solid var(--line-strong) !important; margin-left: -1px;
  background: var(--s3) !important; color: var(--t2) !important; padding: 0 16px; box-shadow: none; cursor: pointer;
  font-size: 13px; font-weight: 500;
}
[data-testid="stButtonGroup"] button[role="radio"] * { color: inherit !important; font-size: 13px !important; }
[data-testid="stButtonGroup"] button[role="radio"]:first-child { border-radius: var(--r) 0 0 var(--r) !important; margin-left: 0; }
[data-testid="stButtonGroup"] button[role="radio"]:last-child { border-radius: 0 var(--r) var(--r) 0 !important; }
[data-testid="stButtonGroup"] button[role="radio"]:hover { background: var(--s2) !important; color: var(--t1) !important; }
[data-testid="stButtonGroup"] button[role="radio"][aria-checked="true"] { position: relative; z-index: 1; font-weight: 600; }
[data-testid="stButtonGroup"] button[role="radio"]:nth-child(1)[aria-checked="true"] { background: rgba(108,194,122,.14) !important; color: var(--low) !important; border-color: rgba(108,194,122,.6) !important; }
[data-testid="stButtonGroup"] button[role="radio"]:nth-child(2)[aria-checked="true"] { background: rgba(233,212,76,.12) !important; color: var(--medium) !important; border-color: rgba(233,212,76,.55) !important; }
[data-testid="stButtonGroup"] button[role="radio"]:nth-child(3)[aria-checked="true"] { background: rgba(245,158,66,.14) !important; color: var(--high) !important; border-color: rgba(245,158,66,.6) !important; }
[data-testid="stButtonGroup"] button[role="radio"]:nth-child(4)[aria-checked="true"] { background: rgba(240,82,79,.14) !important; color: var(--critical) !important; border-color: rgba(240,82,79,.6) !important; }

/* Surfaces. Borders carry hierarchy. Elevation is reserved for the critical panel. */
.card { background: var(--s2); border: 1px solid var(--line); border-radius: var(--r-lg); transition: border-color .2s var(--ease); }
.card:hover { border-color: var(--line-strong); }
.card.static:hover { border-color: var(--line); }
.panel { padding: 18px 20px; }
.sec { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin: 4px 0 -4px; }

.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px; }
.kpi { padding: 20px 22px 18px; min-height: 132px; display: flex; flex-direction: column; justify-content: space-between; }
.kpi-top { display: flex; justify-content: space-between; align-items: center; color: var(--t3); }
.kpi-val { font-family: var(--f-mono) !important; font-size: 40px; line-height: 44px; font-weight: 500; letter-spacing: -.02em; color: var(--t1); font-variant-numeric: tabular-nums; margin-top: 12px; }
.kpi-val .na { font-size: 24px; color: var(--t3); }
.kpi-cap { font-size: 13px; color: var(--t3); margin-top: 6px; }
.kpi.crit { border-color: rgba(240,82,79,.45); }
.kpi.crit .kpi-val { color: var(--critical); }

/* Counter shows the value directly. No count-up on every rerun. */
.cnt { counter-reset: cnt var(--t); }
.cnt::after { content: counter(cnt); }

/* Zones */
.zones { display: grid; grid-template-columns: repeat(auto-fill, minmax(214px, 1fr)); gap: 16px; }
.zone { padding: 20px 22px; display: flex; flex-direction: column; gap: 18px; min-height: 164px; }
.zone-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.zone-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.zone-stat .lbl { font-size: 12px; }
.zone-stat .v { font-family: var(--f-mono) !important; font-size: 22px; line-height: 28px; color: var(--t1); }
.fill { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }
.fill-row { display: flex; align-items: center; gap: 12px; }
.fill-bar { height: 4px; border-radius: 2px; flex: none; }
.fill-num { font-family: var(--f-mono) !important; font-size: 13px; color: var(--t1); }

/* Status chips. Urgency codes stay in mono so they read as data. */
.pill {
  position: relative; display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 999px;
  font-family: var(--f-mono) !important; font-size: 11px; font-weight: 500; letter-spacing: .04em;
  border: 1px solid; white-space: nowrap; vertical-align: middle;
}
.pill-CRITICAL { color: var(--critical); background: rgba(240,82,79,.12); border-color: rgba(240,82,79,.55); }
.pill-HIGH { color: var(--high); background: rgba(245,158,66,.12); border-color: rgba(245,158,66,.5); }
.pill-MEDIUM { color: var(--medium); background: rgba(233,212,76,.10); border-color: rgba(233,212,76,.45); }
.pill-LOW { color: var(--low); background: rgba(108,194,122,.12); border-color: rgba(108,194,122,.45); }
.chip { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: var(--r); border: 1px solid var(--line-strong); font-family: var(--f-mono) !important; font-size: 12px; color: var(--t2); white-space: nowrap; }
.chip.ok { color: var(--low); border-color: rgba(108,194,122,.5); }
.chip.warn { color: var(--high); border-color: rgba(245,158,66,.5); }
.chip.bad { color: var(--critical); border-color: rgba(240,82,79,.5); }
.chip.info { color: var(--accent); border-color: var(--accent-line); }
.tag { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: var(--r); background: var(--s3); font-family: var(--f-mono) !important; font-size: 12px; color: var(--t2); }

/* Timeline. A new event gets one highlight. Nothing else moves. */
.tl { list-style: none !important; margin: 0 !important; padding: 0 !important; position: relative; display: flex; flex-direction: column; }
.tl::before { content: ""; position: absolute; left: 5px; top: 16px; bottom: 16px; width: 1px; background: var(--line-strong); }
.tl li { position: relative; display: grid; grid-template-columns: 1fr; gap: 3px; padding: 12px 0 12px 26px; margin: 0; }
.tl.wide li { grid-template-columns: 1fr auto; gap: 4px 16px; }
.tl-node { position: absolute; left: 0; top: 17px; width: 11px; height: 11px; border-radius: 50%; background: var(--bg); border: 2px solid var(--c, var(--t2)); }
.tl-title { font-size: 15px; font-weight: 500; color: var(--t1); }
.tl-sub { font-size: 13px; color: var(--t2); grid-column: 1; }
.tl-time { font-family: var(--f-mono) !important; font-size: 12px; color: var(--t3); white-space: nowrap; margin-top: 2px; }
.tl.wide .tl-time { grid-row: 1; grid-column: 2; text-align: right; padding-top: 3px; margin: 0; }
.tl li.fresh .tl-node::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; border: 1px solid var(--c); animation: blip 1.2s ease-out 1 both; }
@keyframes blip { 0% { opacity: .9; transform: scale(.6); } 100% { opacity: 0; transform: scale(1.8); } }

/* Queue rows */
.queue { display: flex; flex-direction: column; gap: 8px; }
.q { padding: 14px 16px; display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; align-items: center; }
.q-title { font-size: 15px; font-weight: 500; color: var(--t1); }
.q-sub { font-size: 13px; color: var(--t2); grid-column: 1; }
.q .pill { grid-row: 1 / span 2; grid-column: 2; }

/* Tables */
.tbl-meta { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 13px; color: var(--t3); }
.tbl-meta .sep { width: 1px; height: 14px; background: var(--line-strong); }
.tbl-wrap { max-height: 620px; overflow: auto; background: var(--s2); border: 1px solid var(--line); border-radius: var(--r-lg); margin-top: 10px; }
.tbl { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 14px; }
.tbl th {
  position: sticky; top: 0; z-index: 1; background: var(--s2); text-align: left; padding: 12px 16px; white-space: nowrap;
  font-size: 12px; font-weight: 500; color: var(--t2); border-bottom: 1px solid var(--line-strong);
}
.tbl td { padding: 12px 16px; color: var(--t1); white-space: nowrap; border-bottom: 1px solid var(--line); }
.tbl tbody tr:last-child td { border-bottom: 0; }
.tbl tbody tr:hover td { background: var(--s3); }
.tbl .num { text-align: right; font-family: var(--f-mono) !important; font-variant-numeric: tabular-nums; }
.tbl th.num { text-align: right; }
.tbl .idc { font-family: var(--f-mono) !important; color: var(--t3); }
.tbl .wrap { white-space: normal; min-width: 240px; color: var(--t2); }
.score { display: inline-flex; align-items: center; gap: 10px; justify-content: flex-end; }
.score i { display: block; height: 3px; border-radius: 2px; background: var(--accent); }

/* A field directly above a rendered field error turns red */
[data-testid="stElementContainer"]:has(+ [data-testid="stElementContainer"] .field-error)
  :is([data-testid="stTextInputRootElement"], [data-testid="stNumberInputContainer"], [data-testid="stTextAreaRootElement"], [data-testid="stSelectbox"] [role="group"]) {
  border-color: var(--critical) !important;
}

/* Banners and field errors */
.banner { display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; border-radius: var(--r); border-left: 2px solid var(--c); background: var(--bg-tint); font-size: 14px; color: var(--t1); line-height: 22px; }
.banner .ms { color: var(--c); font-size: 20px; margin-top: 1px; }
.banner.ok { --c: var(--low); --bg-tint: rgba(108,194,122,.09); }
.banner.err { --c: var(--critical); --bg-tint: rgba(240,82,79,.09); }
.banner.info { --c: var(--accent); --bg-tint: var(--accent-soft); }
.banner.warn { --c: var(--high); --bg-tint: rgba(245,158,66,.09); }
.field-error { display: flex; align-items: center; gap: 6px; margin-top: -6px; font-size: 13px; color: #FF8A88; }
.field-error .ms { font-size: 16px; }

.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 40px 24px; text-align: center; background: var(--s2); border: 1px dashed var(--line-strong); border-radius: var(--r-lg); }
.empty .ms { font-size: 30px; color: var(--t3); }
.empty p { margin: 0; color: var(--t2); max-width: 46ch; font-size: 15px; line-height: 24px; }

/* Add data tiles: quiet until hovered */
.st-key-tile_org, .st-key-tile_req, .st-key-tile_sup {
  background: var(--s2); border: 1px solid var(--line); border-radius: var(--r-lg); padding: 22px 22px 20px; min-height: 260px;
  transition: border-color .2s var(--ease);
}
.st-key-tile_org:hover, .st-key-tile_req:hover, .st-key-tile_sup:hover { border-color: var(--accent-line); }
.st-key-tile_org > [data-testid="stElementContainer"]:last-child,
.st-key-tile_req > [data-testid="stElementContainer"]:last-child,
.st-key-tile_sup > [data-testid="stElementContainer"]:last-child { margin-top: auto; }
.tile-icon { width: 40px; height: 40px; display: grid; place-items: center; border-radius: var(--r); background: var(--accent-soft); color: var(--accent); margin-bottom: 16px; }
.tile-count { font-size: 13px; color: var(--t3); margin-top: 8px; font-family: var(--f-mono) !important; }

/* Match panel. The result is the focus, not the background. */
.st-key-hero {
  position: relative; overflow: hidden; min-height: 320px; border: 1px solid var(--line); border-radius: var(--r-lg);
  background: var(--s2); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 36px 24px;
}
.st-key-hero > * { position: relative; z-index: 1; width: auto; }
.hero-copy { text-align: center; display: flex; flex-direction: column; gap: 8px; align-items: center; margin-bottom: 18px; }
.hero-copy .h2 { font-size: 20px; }
.hero-copy p { margin: 0; color: var(--t2); font-size: 15px; line-height: 24px; max-width: 56ch; }
.st-key-hero button[data-testid="stBaseButton-primary"] { min-height: 46px; padding: 0 28px; }

.result { display: grid; grid-template-columns: auto 1fr; gap: 6px 28px; align-items: center; padding: 26px 28px; border: 1px solid var(--accent-line); border-radius: var(--r-lg); background: var(--s2); }
.result-num { grid-row: 1 / span 3; font-family: var(--f-mono) !important; font-size: 72px; line-height: 80px; font-weight: 500; color: var(--accent); font-variant-numeric: tabular-nums; }
.result-t { font-size: 18px; font-weight: 600; color: var(--t1); }
.result-s { font-size: 14px; color: var(--t2); }
.result-m { font-size: 12px; color: var(--t3); }

/* JSON viewer */
.json { background: #080D11; border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; }
.json-bar { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; border-bottom: 1px solid var(--line); background: var(--s1); }
.json pre { margin: 0; padding: 16px 20px; max-height: 560px; overflow: auto; font-family: var(--f-mono) !important; font-size: 13px; line-height: 22px; color: rgba(230,236,240,.88); }
.j-k { color: var(--accent); } .j-s { color: rgba(230,236,240,.88); } .j-n { color: var(--high); } .j-b { color: #B794F6; } .j-p { color: var(--t3); }
.ln { display: inline-block; width: 34px; color: var(--t3); user-select: none; opacity: .7; }

/* Report list (Mongo) */
.st-key-reports [data-testid="stVerticalBlock"] { gap: 10px; }
.rep { padding: 2px 0; display: flex; flex-direction: column; gap: 6px; }
.rep-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.rep-desc { font-size: 14px; line-height: 22px; color: var(--t2); }
.rep-meta { font-family: var(--f-mono) !important; font-size: 12px; color: var(--t3); }
[class*="st-key-rep_"] { background: var(--s2); border: 1px solid var(--line); border-radius: var(--r-lg); padding: 16px 16px 12px; transition: border-color .2s var(--ease); }
[class*="st-key-rep_"]:has(.on) { border-color: var(--accent-line); }

/* Native widgets */
[data-testid="stToast"], [data-testid="stToastContainer"] > div {
  background: var(--s2) !important; border: 1px solid var(--line-strong) !important; border-left: 2px solid var(--accent) !important;
  border-radius: var(--r-lg) !important; color: var(--t1) !important; width: 340px;
}
[data-testid="stToastContainer"] { top: auto !important; right: 24px !important; bottom: 24px !important; left: auto !important; }
[data-testid="stExpander"] { border: 0 !important; background: transparent; }
[data-testid="stExpander"] details { border: 1px solid var(--line) !important; border-radius: var(--r-lg) !important; background: var(--s2); }
[data-testid="stExpander"] summary { color: var(--t2); font-size: 14px; font-weight: 500; }
[data-testid="stSpinner"] p, [data-testid="stSpinner"] { color: var(--t2); }
[data-testid="stAlert"] { border-radius: var(--r); }

[data-testid="stDialog"] { background: rgba(5,8,11,.78) !important; }
[data-testid="stDialog"] > div {
  background: var(--s2) !important; border: 1px solid var(--line-strong) !important; border-radius: var(--r-lg) !important;
  width: 680px !important; max-width: calc(100vw - 32px) !important;
}
[data-testid="stDialog"] section[role="dialog"] { padding: 8px 12px 12px; }
[data-testid="stDialog"] h2 { font-size: 20px; font-weight: 600; letter-spacing: -.01em; color: var(--t1); text-transform: none; }

.footer { margin-top: 28px; padding: 16px 0 0; border-top: 1px solid var(--line); font-size: 12px; color: var(--t3); }

.sync { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--t3); }
.sync b { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
@media (max-width: 900px) {
  [data-testid="stMainBlockContainer"], .block-container { padding: 24px 18px 40px !important; }
  .h1 { font-size: 24px; line-height: 30px; }
  .kpi-val { font-size: 32px; line-height: 36px; }
}
"""

# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------
def _json_default(obj):
    """Make Mongo/SQL values (datetime, ObjectId, Decimal) JSON safe."""
    if isinstance(obj, datetime):
        return obj.isoformat()
    if isinstance(obj, Decimal):
        return float(obj)
    return str(obj)


def fmt_dt(value, with_seconds: bool = False) -> str:
    """Short human date, e.g. '18 Oct, 14:02'."""
    if isinstance(value, datetime):
        return value.strftime("%d %b, %H:%M:%S" if with_seconds else "%d %b, %H:%M")
    return str(value) if value is not None else "n/a"


def _is_num(v) -> bool:
    return isinstance(v, (int, float, Decimal)) and not isinstance(v, bool)


def fmt_num(v) -> str:
    """Thousands-separated number; trims pointless decimals."""
    if isinstance(v, Decimal):
        v = float(v)
    if isinstance(v, float):
        return f"{v:,.2f}".rstrip("0").rstrip(".")
    return f"{v:,}"


def icon(name: str, size: int | None = None) -> str:
    """Material Symbols glyph for custom HTML (same family Streamlit ships)."""
    style = f' style="font-size:{size}px"' if size else ""
    return f'<span class="ms" aria-hidden="true"{style}>{name}</span>'


def pill(level) -> str:
    """Urgency tag. CRITICAL pulses, HIGH glows, MEDIUM and LOW stay calm."""
    lvl = str(level).upper()
    if lvl not in URGENCY_RANK:
        return f'<span class="chip">{escape(str(level))}</span>'
    return f'<span class="pill pill-{lvl}">{lvl}</span>'


def banner(kind: str, text: str) -> str:
    """Inline message. kind: ok | err | info | warn."""
    glyph = {"ok": "check_circle", "err": "error", "info": "info", "warn": "warning"}[kind]
    return f'<div class="banner {kind}">{icon(glyph)}<div>{text}</div></div>'


def page_header(crumb: str, title: str, sub: str) -> str:
    """Heading block. The breadcrumb argument stays so existing calls still work, but it is not shown."""
    return (f'<div class="page-head"><h1 class="h1">{escape(title)}</h1>'
            f'<p class="h1-sub">{escape(sub)}</p></div>')

def section_title(text: str) -> None:
    st.html(f'<div class="sec"><h2 class="h2 disp">{escape(text)}</h2></div>')


def empty_state(glyph: str, text: str) -> str:
    return f'<div class="empty">{icon(glyph)}<p>{escape(text)}</p></div>'


# Services that already failed during this script run (module is re-executed on every
# rerun, so this resets itself). Keeps the page to one banner per service.
_SEEN: set[str] = set()


def safe_call(fn, *args, label: str = "Database", **kwargs):
    """Run a backend call. On failure show ONE inline red banner per service and return None."""
    try:
        return fn(*args, **kwargs)
    except Exception as exc:  # noqa: BLE001 - UI must never crash on a DB error
        logging.exception("%s call failed", label)
        if label not in _SEEN:
            _SEEN.add(label)
            short = escape(str(exc)[:160])
            st.html(banner("err", f"<b>{escape(label)} unavailable.</b> {short}. "
                                  "Check that Docker is running, then press Refresh."))
        return None


# ---------------------------------------------------------------------------
# Component builders (return HTML strings; one line per element keeps the
# markdown parser out of the way)
# ---------------------------------------------------------------------------
def brand_html() -> str:
    """Radar mark drawn in pure CSS (st.html strips inline SVG)."""
    return ('<div class="brand"><div class="brand-mark"><i class="bm-sweep"></i><i class="bm-blip"></i></div>'
            '<div class="brand-text"><div class="brand-name disp">CrisisLink</div>'
            '<div class="brand-sub">Disaster Resource Coordination</div></div></div>')


def status_html(health: dict) -> str:
    rows = []
    for key, label in (("mysql", "MySQL"), ("mongo", "MongoDB")):
        ok, ms = health.get(key, (False, None))
        cls = "" if ok else " down"
        ms_txt = f"{ms} ms" if ok and ms is not None else "offline"
        rows.append(f'<div class="sys-row"><div class="sys-name"><span class="sys-dot{cls}"></span>'
                    f'<span class="t">{label}</span></div><span class="sys-ms mono">{ms_txt}</span></div>')
    return f'<div class="sys">{"".join(rows)}</div>'


def kpi_html(items: list[dict]) -> str:
    cards = []
    for it in items:
        raw = it["value"]
        if raw is None:  # data source unavailable: say so instead of showing a fake zero
            v, num = 0, '<span class="na">n/a</span>'
        else:
            v = int(raw)
            num = (f'<span class="cnt" style="--t:{v}" role="img" aria-label="{v}"></span>'
                   if v < 1000 else f"{v:,}")
        crit = " crit" if it.get("crit") and v > 0 else ""
        cards.append(
            f'<div class="card kpi{crit}"><div class="kpi-top"><span class="lbl">{escape(it["label"])}</span>'
            f'{icon(it["icon"], 18)}</div><div><div class="kpi-val">{num}</div>'
            f'<div class="kpi-cap">{escape(it["caption"])}</div></div></div>')
    return f'<div class="kpis">{"".join(cards)}</div>'


def _health_color(pct: float) -> str:
    """Fulfilment colour. Teal when healthy, amber when short, red when badly short.
    Yellow is reserved for medium urgency, so it never appears here."""
    if pct < 40:
        return "#F0524F"
    if pct < 70:
        return "#F59E42"
    return "#3FE0D0"


def build_zones(situation: list, summary: list, requests: list) -> list[dict]:
    """Merge the situation view, zone summary and request list into one model per zone."""
    pct_by_zone = {r["zone"]: float(r.get("fulfillment_pct") or 0) for r in summary}
    worst: dict[str, str] = {}
    for r in requests:
        if r.get("status") in ("DELIVERED", "CANCELLED"):
            continue
        z, u = r.get("zone"), str(r.get("urgency", "")).upper()
        if URGENCY_RANK.get(u, 0) > URGENCY_RANK.get(worst.get(z, ""), 0):
            worst[z] = u
    zones = []
    for r in situation:
        z = r["zone"]
        zones.append({
            "zone": z,
            "open": int(r.get("open_requests") or 0),
            "critical": int(r.get("critical_requests") or 0),
            "matches": int(r.get("active_matches") or 0),
            "pct": min(pct_by_zone.get(z, 0.0), 100.0),
            "worst": "CRITICAL" if int(r.get("critical_requests") or 0) else worst.get(z, "LOW"),
        })
    return zones


def zones_html(zones: list[dict]) -> str:
    cards = []
    for z in zones:
        color = _health_color(z["pct"])
        cards.append(
            f'<div class="card zone"><div class="zone-top"><div class="h3">{escape(z["zone"])}</div>{pill(z["worst"])}</div>'
            f'<div class="zone-stats">'
            f'<div class="zone-stat"><div class="lbl">Open</div><div class="v mono">{z["open"]}</div></div>'
            f'<div class="zone-stat"><div class="lbl">Critical</div><div class="v mono">{z["critical"]}</div></div>'
            f'<div class="zone-stat"><div class="lbl">Matches</div><div class="v mono">{z["matches"]}</div></div></div>'
            f'<div class="fill"><div class="lbl">Fulfilled</div><div class="fill-row">'
            f'<span class="fill-bar" style="width:{max(z["pct"], 2) * 0.8:.0f}%;background:{color}"></span>'
            f'<span class="fill-num mono">{z["pct"]:.0f}%</span></div></div></div>')
    return f'<div class="zones">{"".join(cards)}</div>'


def timeline_html(events: list, wide: bool = False) -> str:
    if not events:
        return empty_state("sensors", "No events yet. Activity appears here as soon as data is added.")
    now = datetime.now()
    items = []
    for ev in events:
        etype = str(ev.get("entity_type", "")).upper()
        ts = ev.get("timestamp")
        fresh = " fresh" if isinstance(ts, datetime) and 0 <= (now - ts).total_seconds() < 90 else ""
        title = f"{str(ev.get('action', '')).title()} {etype.lower()} #{ev.get('entity_id', '')}"
        sub = f"{ev.get('actor_name', '')}, {ev.get('zone', '')}"
        items.append(
            f'<li class="{fresh.strip()}" style="--c:{ENTITY_COLORS.get(etype, "#9AAAB7")}"><span class="tl-node"></span>'
            f'<div class="tl-title">{escape(title)}</div><div class="tl-sub">{escape(sub)}</div>'
            f'<div class="tl-time mono">{escape(fmt_dt(ts))}</div></li>')
    return f'<ol class="tl{" wide" if wide else ""}">{"".join(items)}</ol>'


def queue_html(rows: list) -> str:
    if not rows:
        return empty_state("task_alt", "Every open request has a confirmed match.")
    items = []
    for r in rows:
        title = f"{r.get('resource_name', '')}, {fmt_num(r.get('quantity', 0))}"
        sub = f"{r.get('org_name', '')}, {r.get('zone', '')}"
        items.append(f'<div class="card q"><div class="q-title">{escape(title)}</div>'
                     f'<div class="q-sub">{escape(sub)}</div>{pill(r.get("urgency", ""))}</div>')
    return f'<div class="queue">{"".join(items)}</div>'


# Status chips: value -> colour class
_CHIP = {
    "OPEN": "info", "MATCHED": "info", "PARTIAL": "warn", "DISPATCHED": "warn", "DELIVERED": "ok", "CANCELLED": "bad",    "AVAILABLE": "ok", "RESERVED": "warn", "DEPLETED": "bad",
    "PENDING": "warn", "CONFIRMED": "ok", "REJECTED": "bad", "COMPLETED": "ok",
}
_SCORE_COLS = {"match_score", "fulfillment_pct"}


def _cell(col: str, v) -> tuple[str, str]:
    """Return (css class, inner html) for one table cell."""
    if v is None:
        return "muted", "n/a"
    if col == "urgency":
        return "", pill(v)
    if col.endswith("status"):
        return "", f'<span class="chip {_CHIP.get(str(v).upper(), "")}">{escape(str(v))}</span>'
    if col in _SCORE_COLS and _is_num(v):
        f = float(v)
        bar = f'<i style="width:{max(min(f, 100), 0) * 0.6:.0f}px"></i>'
        return "num", f'<span class="score">{bar}<span>{fmt_num(v)}</span></span>'
    if col == "id" or col.endswith("_id"):
        return "idc", f"#{escape(str(v))}"
    if isinstance(v, datetime):
        return "mono", escape(fmt_dt(v))
    if _is_num(v):
        return "num", fmt_num(v)
    if isinstance(v, (list, tuple, set)):
        return "", " ".join(f'<span class="tag">{escape(str(i))}</span>' for i in v)
    if col == "description":
        return "wrap", escape(str(v))
    return "", escape(str(v))


def table_html(rows: list, name: str, note: str = "") -> str:
    """Custom table: sticky header, mono numerals, urgency pills, trackless score bars."""
    if not rows:
        return empty_state("table_rows", "No records yet. Add data and run the auto-match to fill this report.")
    cols = list(rows[0].keys())
    num_cols = {c for c in cols if all(_is_num(r.get(c)) or r.get(c) is None for r in rows)
                and not (c == "id" or c.endswith("_id"))}
    head = "".join(
        f'<th class="{"num" if (c in num_cols or c in _SCORE_COLS) else ""}">{escape(c.replace("_", " "))}</th>'
        for c in cols)
    body = []
    for r in rows:
        tds = []
        for c in cols:
            cls, inner = _cell(c, r.get(c))
            tds.append(f'<td class="{cls}">{inner}</td>')
        body.append(f'<tr>{"".join(tds)}</tr>')
    meta = (f'<div class="tbl-meta"><span class="mono">{len(rows)} rows</span><span class="sep"></span>'
            f'<span class="mono">{escape(name)}</span><span class="sep"></span>'
            f'<span>Generated {datetime.now().strftime("%H:%M:%S")}</span>'
            + (f'<span class="sep"></span><span>{escape(note)}</span>' if note else "") + '</div>')
    return (f'{meta}<div class="tbl-wrap"><table class="tbl"><thead><tr>{head}</tr></thead>'
            f'<tbody>{"".join(body)}</tbody></table></div>')


_JSON_TOKEN = re.compile(
    r'("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)')


def _hl_json_line(line: str) -> str:
    out, pos = [], 0
    for m in _JSON_TOKEN.finditer(line):
        out.append(escape(line[pos:m.start()]))
        s, colon, lit, num = m.groups()
        if s is not None and colon:
            out.append(f'<span class="j-k">{escape(s)}</span><span class="j-p">{escape(colon)}</span>')
        elif s is not None:
            out.append(f'<span class="j-s">{escape(s)}</span>')
        elif lit:
            out.append(f'<span class="j-b">{lit}</span>')
        else:
            out.append(f'<span class="j-n">{num}</span>')
        pos = m.end()
    out.append(escape(line[pos:]))
    return "".join(out)


def json_html(obj, title: str) -> str:
    """Syntax-highlighted JSON viewer with line numbers."""
    text = json.dumps(obj, indent=2, default=_json_default)
    lines = [f'<span class="ln">{i}</span>{_hl_json_line(l)}' for i, l in enumerate(text.splitlines(), 1)]
    return (f'<div class="json"><div class="json-bar"><span class="lbl">{escape(title)}</span>'
            f'<span class="mono muted" style="font-size:12px">{len(lines)} lines</span></div>'
            f'<pre>{chr(10).join(lines)}</pre></div>')


# ---------------------------------------------------------------------------
# Cached health probe for the sidebar status block (keeps reruns snappy)
# ---------------------------------------------------------------------------
@st.cache_data(ttl=8, show_spinner=False)
def probe_health() -> dict:
    out = {}
    for key, fn, args in (("mysql", db_sql.get_situation_report, ()),
                          ("mongo", db_nosql.get_recent_events, (1,))):
        t0 = time.perf_counter()
        try:
            fn(*args)
            out[key] = (True, int((time.perf_counter() - t0) * 1000))
        except Exception:  # noqa: BLE001
            out[key] = (False, None)
    return out


def log_event(entity_type, entity_id, action, actor_org_id, actor_name, details, zone) -> bool:
    """Write an audit event to MongoDB via db_nosql.insert_event."""
    event = {
        "event_id": new_event_id(), "entity_type": entity_type, "entity_id": entity_id,
        "action": action, "actor_org_id": actor_org_id, "actor_name": actor_name,
        "details": details, "timestamp": datetime.now(), "zone": zone,
    }
    try:
        db_nosql.insert_event(event)
        return True
    except Exception:  # noqa: BLE001
        logging.exception("Audit event failed")
        return False

# ---------------------------------------------------------------------------
# Add Data dialogs (st.dialog on modern Streamlit, expander on older versions)
# ---------------------------------------------------------------------------
def _modal(title: str):
    if hasattr(st, "dialog"):
        for kwargs in ({"width": "medium", "on_dismiss": "rerun"}, {"width": "medium"}, {}):
            try:  # newest options first; fall back for older Streamlit releases
                return st.dialog(title, **kwargs)
            except Exception:  # noqa: BLE001
                continue

    def decorator(fn):
        def wrapper(*args, **kwargs):
            with st.expander(title, expanded=True):
                return fn(*args, **kwargs)
        return wrapper
    return decorator


class FormState:
    """Collects per-field errors and renders them under the offending inputs."""

    def __init__(self) -> None:
        self.slots: dict[str, object] = {}
        self.errors: dict[str, str] = {}

    def slot(self, key: str) -> None:
        """Reserve a spot directly under the input that uses widget key `key`."""
        self.slots[key] = st.empty()

    def fail(self, key: str, message: str) -> None:
        self.errors[key] = message

    def show(self, banner_slot) -> bool:
        """Render errors. Returns True when there is at least one."""
        if not self.errors:
            return False
        n = len(self.errors)
        banner_slot.html(banner("err", f"<b>{n} field{'s' if n != 1 else ''} need attention.</b> "
                                       "Your entries are kept, fix them and submit again."))
        for key, msg in self.errors.items():
            self.slots[key].html(f'<div class="field-error">{icon("error")}<span>{escape(msg)}</span></div>')
        return True


def _action_row(submit_label: str):
    """Right-aligned Cancel + primary submit inside a form. Returns (cancel, submit)."""
    _, c_cancel, c_submit = st.columns([2, 1, 1.5])
    cancel = c_cancel.form_submit_button("Cancel", use_container_width=True)
    submit = c_submit.form_submit_button(submit_label, type="primary", use_container_width=True)
    return cancel, submit


def _after_insert(kind: str, new_id: int, banner_slot, audit_ok: bool, title: str) -> None:
    st.cache_data.clear()
    msg = f"<b>{escape(title)}</b> saved with ID {new_id}."
    banner_slot.html(banner("ok", msg))
    if not audit_ok:
        st.html(banner("warn", "Saved to SQL, but the MongoDB audit event could not be written."))
    st.toast(f"{kind} saved (ID {new_id})", icon=":material/check_circle:")


@_modal("Register organization")
def dialog_org() -> None:
    banner_slot = st.empty()
    fs = FormState()
    with st.form("form_org"):
        name = st.text_input("Organization name", key="org_name", placeholder="Goonj Foundation")
        fs.slot("org_name")
        c1, c2 = st.columns(2)
        with c1:
            org_type = st.selectbox("Type", ORG_TYPES, key="org_type")
        with c2:
            zone = st.text_input("Zone", key="org_zone", placeholder="Zone-A")
            fs.slot("org_zone")
        contact = st.text_input("Contact person", key="org_contact", placeholder="Ravi Sharma")
        fs.slot("org_contact")
        c3, c4 = st.columns(2)
        with c3:
            phone = st.text_input("Phone (10 digits)", key="org_phone", max_chars=10, placeholder="9876543210")
            fs.slot("org_phone")
        with c4:
            email = st.text_input("Email", key="org_email", placeholder="name@organization.org")
            fs.slot("org_email")
        cancel, submit = _action_row("Register")

    if cancel:
        st.rerun()
    if not submit:
        return
    name, zone, contact, phone, email = (s.strip() for s in (name, zone, contact, phone, email))
    if not name:
        fs.fail("org_name", "Organization name is required.")
    if not zone:
        fs.fail("org_zone", "Zone is required.")
    if not contact:
        fs.fail("org_contact", "Contact person is required.")
    if not validate_phone(phone):
        fs.fail("org_phone", "Phone must be exactly 10 digits.")
    if not validate_email(email):
        fs.fail("org_email", "Enter a valid email address.")
    if fs.show(banner_slot):
        return
    try:
        org_id = db_sql.insert_organization(Organization(None, name, org_type, contact, phone, email, zone))
    except Exception as exc:  # noqa: BLE001
        logging.exception("insert_organization failed")
        banner_slot.html(banner("err", f"<b>Could not save organization.</b> {escape(str(exc)[:160])}"))
        return
    audit_ok = log_event("ORG", org_id, "CREATED", org_id, name, {"org_type": org_type}, zone)
    _after_insert("Organization", org_id, banner_slot, audit_ok, name)


def _org_picker(label: str, key: str):
    orgs = safe_call(db_sql.get_all_organizations, label="SQL") or []
    if not orgs:
        st.html(banner("warn", "Register an organization first, then come back to add this record."))
        return None
    return st.selectbox(label, orgs, key=key, format_func=lambda o: f"{o['org_name']} ({o['zone']})")


@_modal("Submit request")
def dialog_request() -> None:
    banner_slot = st.empty()
    fs = FormState()
    org = _org_picker("Requesting organization", "req_org")
    if org is None:
        return
    with st.form("form_request"):
        c1, c2 = st.columns(2)
        with c1:
            rtype = st.selectbox("Resource type", RESOURCE_TYPES, key="req_type")
        with c2:
            rname = st.text_input("Resource name", key="req_name", placeholder="Cooked meal packets")
            fs.slot("req_name")
        c3, c4 = st.columns(2)
        with c3:
            qty = st.number_input("Quantity", min_value=0, value=1, step=1, key="req_qty")
            fs.slot("req_qty")
        with c4:
            unit = st.text_input("Unit", key="req_unit", value="units")
        urgency = st.segmented_control("Urgency", URGENCY_LEVELS, default="HIGH", key="req_urg")
        fs.slot("req_urg")
        zone = st.text_input("Zone", key="req_zone", placeholder="Zone-A")
        fs.slot("req_zone")
        desc = st.text_area("Description", key="req_desc", height=88, placeholder="What is needed and why")
        cancel, submit = _action_row("Submit request")

    if cancel:
        st.rerun()
    if not submit:
        return
    rname, zone, unit, desc = rname.strip(), zone.strip(), unit.strip() or "units", desc.strip()
    if not rname:
        fs.fail("req_name", "Resource name is required.")
    if not validate_positive_int(qty):
        fs.fail("req_qty", "Quantity must be a positive whole number.")
    if not urgency or not validate_enum(urgency, URGENCY_LEVELS):
        fs.fail("req_urg", "Choose an urgency level.")
    if not zone:
        fs.fail("req_zone", "Zone is required.")
    if fs.show(banner_slot):
        return
    try:
        req_id = db_sql.insert_request(Request(None, org["org_id"], rtype, rname, int(qty), unit, urgency, zone, "OPEN", desc))
    except Exception as exc:  # noqa: BLE001
        logging.exception("insert_request failed")
        banner_slot.html(banner("err", f"<b>Could not save request.</b> {escape(str(exc)[:160])}"))
        return
    audit_ok = log_event("REQUEST", req_id, "CREATED", org["org_id"], org["org_name"],
                         {"resource_name": rname, "quantity": int(qty), "urgency": urgency}, zone)
    _after_insert("Request", req_id, banner_slot, audit_ok, rname)


@_modal("List supply")
def dialog_supply() -> None:
    banner_slot = st.empty()
    fs = FormState()
    org = _org_picker("Supplying organization", "sup_org")
    if org is None:
        return
    with st.form("form_supply"):
        c1, c2 = st.columns(2)
        with c1:
            rtype = st.selectbox("Resource type", RESOURCE_TYPES, key="sup_type")
        with c2:
            rname = st.text_input("Resource name", key="sup_name", placeholder="Drinking water cans")
            fs.slot("sup_name")
        c3, c4 = st.columns(2)
        with c3:
            qty = st.number_input("Quantity available", min_value=0, value=1, step=1, key="sup_qty")
            fs.slot("sup_qty")
        with c4:
            unit = st.text_input("Unit", key="sup_unit", value="units")
        zone = st.text_input("Zone", key="sup_zone", placeholder="Zone-A")
        fs.slot("sup_zone")
        cancel, submit = _action_row("List supply")

    if cancel:
        st.rerun()
    if not submit:
        return
    rname, zone, unit = rname.strip(), zone.strip(), unit.strip() or "units"
    if not rname:
        fs.fail("sup_name", "Resource name is required.")
    if not validate_positive_int(qty):
        fs.fail("sup_qty", "Quantity must be a positive whole number.")
    if not zone:
        fs.fail("sup_zone", "Zone is required.")
    if fs.show(banner_slot):
        return
    try:
        sup_id = db_sql.insert_supply(Supply(None, org["org_id"], rtype, rname, int(qty), unit, zone))
    except Exception as exc:  # noqa: BLE001
        logging.exception("insert_supply failed")
        banner_slot.html(banner("err", f"<b>Could not save supply.</b> {escape(str(exc)[:160])}"))
        return
    audit_ok = log_event("SUPPLY", sup_id, "CREATED", org["org_id"], org["org_name"],
                         {"resource_name": rname, "quantity": int(qty)}, zone)
    _after_insert("Supply", sup_id, banner_slot, audit_ok, rname)

# ---------------------------------------------------------------------------
# Navigation callbacks
# ---------------------------------------------------------------------------
def _goto(page_key: str, **state) -> None:
    st.session_state["nav"] = page_key
    for k, v in state.items():
        st.session_state[k] = v


def _toggle_rail() -> None:
    st.session_state["rail"] = not st.session_state.get("rail", False)


def _select_report(report_id: str) -> None:
    st.session_state["sel_report"] = report_id


def _panel(inner: str) -> str:
    return f'<div class="card static panel">{inner}</div>'


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------
NETWORK_TEMPLATE = r"""<!doctype html>
<html><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400..600&family=Geist+Mono:wght@400&display=swap" rel="stylesheet">
<style>
html,body{margin:0;background:transparent;font-family:'Geist',system-ui,sans-serif;color:#E6ECF0}
.wrap{background:#121C24;border:1px solid #24313C;border-radius:10px;padding:16px 18px 14px;box-sizing:border-box}
.head{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
h3{font-size:16px;font-weight:600;margin:0;letter-spacing:-.01em}
.meta{font-family:'Geist Mono',ui-monospace,monospace;font-size:12px;color:#7A8B97}
svg{display:block;width:100%;height:240px;margin-top:6px}
.legend{display:flex;gap:16px;font-size:12px;color:#A6B3BD;margin-top:8px;flex-wrap:wrap}
.sw{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
.node-label{font-family:'Geist',system-ui,sans-serif;font-size:13px;font-weight:600;fill:#E6ECF0;text-anchor:middle}
.node-sub{font-family:'Geist Mono',ui-monospace,monospace;font-size:11px;fill:#7A8B97;text-anchor:middle}
</style></head>
<body>
<div class="wrap">
  <div class="head"><h3>Stock flow between zones</h3><span class="meta" id="meta"></span></div>
  <svg id="net" viewBox="0 0 640 260" preserveAspectRatio="xMidYMid meet" role="img" aria-labelledby="t d">
    <title id="t">Stock flow between zones</title><desc id="d"></desc>
    <g id="lines"></g><g id="nodes"></g>
  </svg>
  <div class="legend">
    <span><i class="sw" style="background:#A6B3BD;opacity:.6"></i>Pending</span>
    <span><i class="sw" style="background:#3FE0D0"></i>Confirmed</span>
    <span><i class="sw" style="background:#F59E42"></i>Dispatched</span>
    <span><i class="sw" style="background:#6CC27A"></i>Completed</span>
  </div>
</div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>
<script>
const DATA = __DATA__;
const NS = "http://www.w3.org/2000/svg";
const COLORS = {PENDING:"#A6B3BD", CONFIRMED:"#3FE0D0", DISPATCHED:"#F59E42", COMPLETED:"#6CC27A"};
const CX = 320, CY = 128, RX = 200, RY = 84;
const linesG = document.getElementById("lines"), nodesG = document.getElementById("nodes");
const zones = DATA.zones, matches = DATA.matches;

document.getElementById("meta").textContent =
  matches.length + (matches.length === 1 ? " match" : " matches") + " · " +
  zones.length + (zones.length === 1 ? " zone" : " zones");
document.getElementById("d").textContent =
  matches.length ? matches.length + " matches drawn between " + zones.length + " zones." : "No matches yet.";

const pos = {};
zones.forEach((z, i) => {
  if (zones.length === 1) { pos[z] = {x: CX, y: CY}; return; }
  const a = -Math.PI / 2 + i * 2 * Math.PI / zones.length;
  pos[z] = {x: CX + RX * Math.cos(a), y: CY + RY * Math.sin(a)};
});

const groups = {};
matches.forEach(m => { const k = [m.from, m.to].sort().join("|"); groups[k] = (groups[k] || 0) + 1; });
const seen = {};
const lineEls = [];
matches.forEach(m => {
  const k = [m.from, m.to].sort().join("|");
  const idx = seen[k] || 0; seen[k] = idx + 1;
  const w = Math.max(2, Math.min(10, Math.log10(Math.max(m.qty, 1)) * 3.2 + 1.5));
  let d;
  if (m.from === m.to) {
    const p = pos[m.from], off = -44 - idx * 14;
    d = `M${p.x - 12},${p.y - 34} C${p.x - 60},${p.y + off} ${p.x + 60},${p.y + off} ${p.x + 12},${p.y - 34}`;
  } else {
    const a = pos[m.from], b = pos[m.to];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const bend = (idx - (groups[k] - 1) / 2) * 36;
    const mx = (a.x + b.x) / 2 + (-dy / len) * bend, my = (a.y + b.y) / 2 + (dx / len) * bend;
    d = `M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`;
  }
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d); path.setAttribute("fill", "none");
  path.setAttribute("stroke", COLORS[m.status] || "#A6B3BD");
  path.setAttribute("stroke-width", w); path.setAttribute("stroke-linecap", "round");
  path.setAttribute("opacity", m.status === "PENDING" ? "0.7" : "0.9");
  if (m.status === "PENDING") path.setAttribute("stroke-dasharray", "6 6");
  path.dataset.id = m.id; path.dataset.status = m.status; path.dataset.w = w;
  const t = document.createElementNS(NS, "title");
  t.textContent = `${m.item}, ${m.qty} units, ${m.from} to ${m.to}, ${m.status.toLowerCase()}`;
  path.appendChild(t);
  linesG.appendChild(path); lineEls.push(path);
});

const nodeEls = zones.map(z => {
  const p = pos[z];
  const g = document.createElementNS(NS, "g");
  const c = document.createElementNS(NS, "circle");
  c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); c.setAttribute("r", 34);
  c.setAttribute("fill", "#18242E"); c.setAttribute("stroke", "#34444F"); c.setAttribute("stroke-width", 1.5);
  const l = document.createElementNS(NS, "text");
  l.setAttribute("class", "node-label"); l.setAttribute("x", p.x); l.setAttribute("y", p.y - 2); l.textContent = z;
  const count = matches.filter(m => m.from === z || m.to === z).length;
  const s = document.createElementNS(NS, "text");
  s.setAttribute("class", "node-sub"); s.setAttribute("x", p.x); s.setAttribute("y", p.y + 14);
  s.textContent = count + (count === 1 ? " flow" : " flows");
  g.append(c, l, s); nodesG.appendChild(g);
  return g;
});

// Lines that changed status since the last load get one pulse. Storage can be blocked in the iframe, so it's optional.
let prev = {};
try { prev = JSON.parse(sessionStorage.getItem("crisislink-net") || "{}"); } catch (e) { prev = {}; }
const changed = lineEls.filter(p => prev[p.dataset.id] && prev[p.dataset.id] !== p.dataset.status);
const snapshot = {};
matches.forEach(m => { snapshot[m.id] = m.status; });
try { sessionStorage.setItem("crisislink-net", JSON.stringify(snapshot)); } catch (e) {}

if (window.gsap) {
  gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
    const tl = gsap.timeline({defaults: {ease: "power2.out"}});
    tl.from(nodeEls, {opacity: 0, duration: .5, stagger: .08})
      .from(lineEls, {opacity: 0, duration: .6, stagger: .12}, "-=.2");
    changed.forEach(p => {
      const w = parseFloat(p.dataset.w);
      tl.fromTo(p, {attr: {"stroke-width": w + 5}}, {attr: {"stroke-width": w}, duration: .9, ease: "back.out(2)"}, ">-.2");
    });
  });
}
</script>
</body></html>
"""


def zone_network_html(zones: list, matches: list) -> str:
    """Zone network: one node per zone, one line per non-rejected match."""
    payload = {
        "zones": [str(z) for z in zones],
        "matches": [
            {"id": int(m["match_id"]), "from": str(m["request_zone"]), "to": str(m["supply_zone"]),
             "qty": int(m["matched_qty"] or 0), "status": str(m["match_status"]),
             "item": str(m["supplied_item"])}
            for m in matches if m["match_status"] != "REJECTED"
        ],
    }
    data = json.dumps(payload).replace("</", "<\\/")
    return NETWORK_TEMPLATE.replace("__DATA__", data)

# Cached reads: each Aiven query costs about 265 ms of round trip, so reruns
# within the TTL reuse the result. Writes call st.cache_data.clear().
@st.cache_data(ttl=20, show_spinner=False)
def _cached_situation():
    return db_sql.get_situation_report()


@st.cache_data(ttl=20, show_spinner=False)
def _cached_summary():
    return db_sql.get_zone_summary()


@st.cache_data(ttl=20, show_spinner=False)
def _cached_requests():
    return db_sql.get_all_requests()


@st.cache_data(ttl=20, show_spinner=False)
def _cached_unmet():
    return db_sql.get_unmet_requests()


@st.cache_data(ttl=20, show_spinner=False)
def _cached_events():
    return db_nosql.get_recent_events(3)

@st.cache_data(ttl=20, show_spinner=False)
def _cached_matches():
    return db_sql.get_all_matches()

def page_dashboard() -> None:
    st.session_state["last_sync"] = datetime.now().strftime("%H:%M:%S")

    head, side = st.columns([5, 2], vertical_alignment="center")
    with head:
        st.html(page_header("Command / Live dashboard", "Live Dashboard",
                            "Open needs, matches and recent activity across every zone."))
    with side:
        with st.container(key="sync_box"):
            st.html(f'<div class="sync"><b></b><span class="mono">Synced {st.session_state["last_sync"]}</span></div>')
            st.button("Refresh", icon=":material/refresh:", key="refresh", type="tertiary",
                      on_click=probe_health.clear)

        situation = safe_call(_cached_situation, label="SQL") or []
    summary = safe_call(_cached_summary, label="SQL") or []
    requests = safe_call(_cached_requests, label="SQL") or []
    unmet = safe_call(_cached_unmet, label="SQL") or []
    events = safe_call(_cached_events, label="MongoDB") or []
    matches = safe_call(_cached_matches, label="SQL") or []

    sql_down = "SQL" in _SEEN
    open_req = None if sql_down else sum(int(r.get("open_requests") or 0) for r in situation)
    crit = None if sql_down else sum(int(r.get("critical_requests") or 0) for r in situation)
    active = None if sql_down else sum(int(r.get("active_matches") or 0) for r in situation)
    matched = None if sql_down else sum(int(r.get("total_matched_qty") or 0) for r in situation)
    n_zones = len(situation)
    zone_txt = "database offline" if sql_down else f"across {n_zones} zone{'s' if n_zones != 1 else ''}"

    st.html(kpi_html([
        {"label": "Open requests", "icon": "inbox", "value": open_req, "caption": zone_txt},
        {"label": "Critical requests", "icon": "emergency_home", "value": crit,
         "caption": "database offline" if sql_down else ("need action now" if crit else "nothing critical"), "crit": True},
        {"label": "Active matches", "icon": "hub", "value": active, "caption": "database offline" if sql_down else "pending or confirmed"},
        {"label": "Resources matched", "icon": "inventory_2", "value": matched, "caption": "database offline" if sql_down else "units committed"},
    ]))

    main, rail = st.columns([8, 4], gap="large")
    with main:
        components.html(zone_network_html([r["zone"] for r in situation], matches), height=330)
        section_title("Zone situation")
        zones = build_zones(situation, summary, requests)
        if zones:
            st.html(zones_html(zones))
        elif sql_down:
            st.html(empty_state("cloud_off", "Unavailable while MySQL is offline."))
        else:
            st.html(empty_state("map", "No zone data yet. Register an organization and submit a request "
                                       "to see the situation build up."))
            st.button("Add data", key="empty_add", type="secondary", on_click=_goto, args=("add",))
        with st.expander("Raw situation view"):
            st.html(table_html(situation, "v_situation_report"))
    with rail:
        section_title("Recent events")
        if "MongoDB" in _SEEN:
            st.html(empty_state("cloud_off", "Unavailable while MongoDB is offline."))
        else:
            st.html(_panel(timeline_html(events)))
        section_title("Priority queue")
        if sql_down:
            st.html(empty_state("cloud_off", "Unavailable while MySQL is offline."))
        else:
            st.html(queue_html(unmet[:5]))


def page_add() -> None:
    st.html(page_header("Command / Add data", "Add Data",
                        "Register who is involved, what is needed and what is available."))
    n_org = len(safe_call(db_sql.get_all_organizations, label="SQL") or [])
    n_req = len(safe_call(db_sql.get_all_requests, label="SQL") or [])
    n_sup = len(safe_call(db_sql.get_all_supplies, label="SQL") or [])

    tiles = [
        ("tile_org", "apartment", "Organization", "NGOs, agencies, hospitals and volunteer groups.",
         n_org, "on record", "Add organization", dialog_org),
        ("tile_req", "emergency", "Request", "A shortage in a zone, with urgency and quantity.",
         n_req, "logged", "Add request", dialog_request),
        ("tile_sup", "inventory_2", "Supply", "Stock a donor can release to a zone.",
         n_sup, "listed", "Add supply", dialog_supply),
    ]
    for col, (key, glyph, title, desc, count, word, label, dlg) in zip(st.columns(3, gap="large"), tiles):
        with col:
            with st.container(key=key):
                st.html(f'<div class="tile-icon">{icon(glyph, 22)}</div><div class="h2 disp">{title}</div>'
                        f'<p class="small" style="margin:8px 0 0">{desc}</p>'
                        f'<div class="tile-count mono">{count} {word}</div>')
                if st.button(label, key=f"open_{key}", type="secondary", use_container_width=True):
                    dlg()

    section_title("Latest requests")
    latest = safe_call(db_sql.get_all_requests, label="SQL") or []
    cols = ("request_id", "resource_name", "quantity", "unit", "urgency", "zone", "status")
    st.html(table_html([{c: r.get(c) for c in cols} for r in latest[:5]], "get_all_requests", "Five most recent"))


def page_match() -> None:
    st.html(page_header("Command / Auto-match", "Run Auto-Match",
                        "Pair open requests with available supplies of the same resource type."))
    with st.container(key="hero"):
        st.html('<div class="hero-copy"><div class="h2 disp">Matching engine</div>'
                '<p>Same-zone pairings score highest. Critical requests are matched first.</p></div>')
        sql_ok = probe_health().get("mysql", (False, None))[0]
        run = st.button("Run auto-match algorithm", type="primary", key="run_match", disabled=not sql_ok)
        status = st.empty()
        if not sql_ok:
            st.html(banner("err", "<b>MySQL is offline.</b> Start Docker, then press Refresh on the dashboard."))
        if run and sql_ok:
            status.markdown("<style>.st-key-hero{--sweep:1.4s}</style>", unsafe_allow_html=True)
            with st.spinner("Matching requests to available supplies..."):
                before = safe_call(db_sql.get_all_matches, label="SQL")
                returned = safe_call(db_sql.run_auto_match, label="Auto-match")
                st.cache_data.clear()
                time.sleep(0.7)  # short minimum so the scanning state is perceptible
                after = safe_call(db_sql.get_all_matches, label="SQL")
            if returned is not None:
                # Count real new rows in `matches` (the procedure's own counter reports
                # updated requests, which can differ from inserted matches).
                if before is not None and after is not None:
                    created = max(len(after) - len(before), 0)
                else:
                    created = int(returned)
                st.session_state["last_match"] = {"created": created, "at": datetime.now().strftime("%H:%M:%S")}
                st.toast(f"{created} {'match' if created == 1 else 'matches'} created", icon=":material/bolt:")
            status.empty()

    last = st.session_state.get("last_match")
    if not last:
        return
    if last["created"] > 0:
        n = last["created"]
        num = (f'<span class="cnt" style="--t:{n}" role="img" aria-label="{n}"></span>' if n < 1000 else f"{n:,}")
        st.html(f'<div class="result"><div class="result-num">{num}</div>'
                f'<div class="result-t">{"match" if n == 1 else "matches"} created</div>'
                f'<div class="result-s">Matched requests moved to MATCHED status.</div>'
                f'<div class="result-m mono">Run at {last["at"]}</div></div>')
        st.button("View match report", key="goto_report", type="secondary", icon=":material/arrow_forward:",
                  on_click=_goto, args=("sql",), kwargs={"sql_report": "Match Report (JOIN)"})
    else:
        st.html(banner("info", "No new matches. Either nothing is open or no compatible supplies are available."))


def page_sql() -> None:
    head, pick = st.columns([5, 3], vertical_alignment="bottom")
    with head:
        st.html(page_header("Command / SQL reports", "SQL Reports", "Query results straight from MySQL."))
    with pick:
        choice = st.selectbox("Report", list(SQL_REPORTS), key="sql_report")
    fn, note = SQL_REPORTS[choice]
    rows = safe_call(fn, label="SQL")
    if rows is not None:
        st.html(table_html(rows, fn.__name__, note))


def _mongo_zone_cards(rows: list) -> str:
    cards = []
    for r in rows:
        crit = int(r.get("critical_reports") or 0)
        tags = "".join(f'<span class="tag">{escape(str(t))}</span>' for t in (r.get("report_types") or []))
        cards.append(
            f'<div class="card zone"><div class="zone-top"><div class="h3">{escape(str(r.get("zone", "")))}</div>'
            f'{pill("CRITICAL") if crit else ""}</div>'
            f'<div class="zone-stats" style="grid-template-columns:repeat(2,1fr)">'
            f'<div class="zone-stat"><div class="lbl">Reports</div><div class="v mono">{int(r.get("total_reports") or 0)}</div></div>'
            f'<div class="zone-stat"><div class="lbl">Critical</div><div class="v mono">{crit}</div></div></div>'
            f'<div class="fill"><div class="lbl">Types</div><div style="display:flex;gap:6px;flex-wrap:wrap">{tags}</div>'
            f'<div class="small muted mono" style="margin-top:4px">Latest {escape(fmt_dt(r.get("latest_report")))}</div></div></div>')
    return f'<div class="zones">{"".join(cards)}</div>'


def page_mongo() -> None:
    head, pick = st.columns([5, 3], vertical_alignment="bottom")
    with head:
        st.html(page_header("Command / MongoDB logs", "MongoDB Logs",
                            "Aggregations and the audit trail from the NoSQL layer."))
    with pick:
        choice = st.selectbox("View", MONGO_VIEWS, key="mongo_view")

    if choice == MONGO_VIEWS[0]:
        rows = safe_call(db_nosql.get_field_reports_by_zone, label="MongoDB")
        if rows is not None:
            st.html(_mongo_zone_cards(rows) if rows else empty_state("sensors", "No field reports in range."))

    elif choice == MONGO_VIEWS[1]:
        rows = safe_call(db_nosql.get_critical_reports_with_events, label="MongoDB")
        if rows is None:
            return
        if not rows:
            st.html(empty_state("fact_check", "No critical reports found."))
            return
        ids = [str(r.get("report_id")) for r in rows]
        sel = st.session_state.get("sel_report")
        if sel not in ids:
            sel = ids[0]
        left, right = st.columns([5, 7], gap="large")
        with left:
            with st.container(key="reports"):
                for i, r in enumerate(rows):
                    rid = str(r.get("report_id"))
                    with st.container(key=f"rep_{i}"):
                        desc = str(r.get("description", ""))
                        desc = desc if len(desc) <= 130 else desc[:127] + "..."
                        st.html(f'<div class="rep">{"<span class=on></span>" if rid == sel else ""}'
                                f'<div class="rep-top"><span class="h3 mono">{escape(rid)}</span>{pill(r.get("severity", ""))}</div>'
                                f'<div class="rep-desc">{escape(desc)}</div>'
                                f'<div class="rep-meta mono">{escape(str(r.get("zone", "")))}, '
                                f'{int(r.get("event_count") or 0)} related events</div></div>')
                        st.button("Inspect", key=f"inspect_{i}", type="tertiary", icon=":material/data_object:",
                                  on_click=_select_report, args=(rid,))
        with right:
            chosen = next(r for r in rows if str(r.get("report_id")) == sel)
            st.html(json_html(chosen, "field_reports + event_stream"))
            st.download_button("Download JSON", data=json.dumps(chosen, indent=2, default=_json_default),
                               file_name=f"{sel}.json", mime="application/json", type="tertiary",
                               icon=":material/download:", key="dl_json")

    else:
        rows = safe_call(db_nosql.get_recent_events, 20, label="MongoDB")
        if rows is not None:
            st.html(_panel(timeline_html(rows, wide=True)))


def page_tables() -> None:
    head, pick = st.columns([5, 4], vertical_alignment="bottom")
    with head:
        st.html(page_header("Command / Browse tables", "Browse Tables",
                            "Full rows from the backend's public read functions, newest first."))
    with pick:
        choice = st.selectbox("Table", list(BROWSE_SOURCES), key="browse_table")
        limit = st.selectbox("Rows", ROW_LIMITS, index=1, key="browse_limit")

    rows = safe_call(BROWSE_SOURCES[choice], label="SQL")
    if rows is not None:
        shown = rows[:int(limit)]
        st.html(table_html(shown, choice.split(" (")[0],
                           f"{len(rows)} total, showing {len(shown)}"))

# ---------------------------------------------------------------------------
# Match workflow page (confirm, dispatch, deliver, reject)
# ---------------------------------------------------------------------------
ACTION_ORDER = ["confirm", "dispatch", "deliver", "reject"]
ACTION_LABELS = {"confirm": "Confirm match", "dispatch": "Mark dispatched",
                 "deliver": "Mark delivered", "reject": "Reject match"}
ACTION_ICONS = {"confirm": ":material/task_alt:", "dispatch": ":material/local_shipping:",
                "deliver": ":material/done_all:", "reject": ":material/block:"}


def _run_match_action(match_id: int, action: str) -> None:
    """Button callback: apply one lifecycle step and store a message for the next render."""
    st.cache_data.clear()
    actor = (st.session_state.get("actor") or "").strip() or "Coordinator"
    received = st.session_state.get(f"recv_{match_id}") if action == "deliver" else None
    try:
        result = db_sql.advance_match(match_id, action, actor, received_qty=received)
        msg = (f"Match #{match_id} moved from {result['from']} to {result['to']}. "
               f"Request is now {result['request_status']}.")
        if result.get("shortfall_qty"):
            msg += f" Shortfall of {result['shortfall_qty']} units reopened for re-matching."
        st.session_state["flash"] = ("ok", msg)
    except ValueError as exc:
        st.session_state["flash"] = ("err", str(exc))
    except Exception as exc:  # noqa: BLE001
        logging.exception("advance_match failed")
        st.session_state["flash"] = ("err", f"Could not update match #{match_id}: {str(exc)[:160]}")

def page_flow() -> None:
    st.html(page_header("Command / Match workflow", "Match Workflow",
                        "Confirm, dispatch and close matches. Every step is written to the audit trail."))
    flash = st.session_state.pop("flash", None)
    if flash:
        st.html(banner(flash[0], escape(flash[1])))

    rows = safe_call(db_sql.get_all_matches, label="SQL")
    if rows is None:
        return
    open_rows = [r for r in rows if r["match_status"] not in ("COMPLETED", "REJECTED")]
    if not open_rows:
        st.html(empty_state("task_alt", "No matches are waiting on action. Run auto-match to create new ones."))
        return

    labels = {r["match_id"]: f"#{r['match_id']}  {r['requested_item']} for {r['requesting_org']} "
                             f"({r['match_status']})" for r in open_rows}
    left, right = st.columns([3, 2], gap="large")
    with left:
        cols = ("match_id", "requested_item", "requesting_org", "supplied_item",
                "supplying_org", "matched_qty", "match_status")
        st.html(table_html([{c: r.get(c) for c in cols} for r in open_rows],
                           "matches", f"{len(open_rows)} awaiting action"))
    with right:
        mid = st.selectbox("Match", list(labels), format_func=lambda m: labels[m], key="flow_match")
        row = next(r for r in open_rows if r["match_id"] == mid)
        st.text_input("Acting as", value="Coordinator", key="actor")
        st.html(
            f'<div class="card static panel">'
            f'<div class="lbl">Current status</div>'
            f'<div style="margin:8px 0 14px">{_cell("match_status", row["match_status"])[1]}</div>'
            f'<div class="small">{escape(str(row["matched_qty"]))} units of {escape(str(row["supplied_item"]))} '
            f'from {escape(str(row["supplying_org"]))} ({escape(str(row["supply_zone"]))})</div>'
            f'<div class="small">Requested by {escape(str(row["requesting_org"]))} '
            f'({escape(str(row["request_zone"]))})</div>'
            f'</div>')
        if row["match_status"] == "DISPATCHED":
            st.number_input("Received quantity", min_value=1, max_value=int(row["matched_qty"]),
                            value=int(row["matched_qty"]), step=1, key=f"recv_{mid}",
                            help="Less than the dispatched amount records a shortfall.")
        for action in ACTION_ORDER:
            allowed_from, _ = db_sql.MATCH_TRANSITIONS[action]
            st.button(ACTION_LABELS[action], key=f"act_{action}_{mid}", icon=ACTION_ICONS[action],
                      type="secondary" if action == "reject" else "primary",
                      disabled=row["match_status"] not in allowed_from, use_container_width=True,
                      on_click=_run_match_action, args=(mid, action))

PAGE_FUNCS = {
    "dashboard": page_dashboard,
    "add": page_add,
    "match": page_match,
    "flow": page_flow,
    "sql": page_sql,
    "mongo": page_mongo,
    "tables": page_tables,
}

RADAR_URI = _radar_background()
GRAIN_URI = _grain_background()


def main() -> None:
    if "logging_ready" not in st.session_state:
        setup_logging()
        st.session_state["logging_ready"] = True
    st.session_state.setdefault("rail", False)

    try:
        too_old = tuple(int(x) for x in st.__version__.split(".")[:2]) < (1, 50)
    except ValueError:
        too_old = False

    css = CSS.replace("__RADAR__", RADAR_URI).replace("__GRAIN__", GRAIN_URI)
    if st.session_state["rail"]:
        css += RAIL_CSS
    st.markdown(f"<style>{css}</style>", unsafe_allow_html=True)

    with st.sidebar:
        st.html(brand_html())
        page = st.radio("Navigation", list(PAGES), key="nav", label_visibility="collapsed",
                        format_func=lambda k: f":material/{PAGES[k][1]}: {PAGES[k][0]}")
        with st.container(key="side_bottom"):
            st.html(status_html(probe_health()))
            rail = st.session_state["rail"]
            st.button("" if rail else "Collapse", key="rail_toggle", on_click=_toggle_rail, type="tertiary",
                      icon=":material/chevron_right:" if rail else ":material/chevron_left:")

    if too_old:
        st.html(banner("warn", f"<b>Streamlit {escape(st.__version__)} detected.</b> This design is built for "
                               "1.50 or newer. Run <span class='mono'>pip install -U streamlit</span> for the intended look."))
    PAGE_FUNCS[page]()

    st.html('<div class="footer">CrisisLink, a portfolio project for SDG 11 and 17.</div>')

main()
