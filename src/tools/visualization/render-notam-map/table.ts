// The list under the map: every NOTAM, mapped ones numbered, FIR-wide and unmapped ones marked.

import { escapeHtml } from "../../../utils/escape-xml";
import { notamCategory } from "../../../utils/notam/notam-category";
import type { PlacedNotam, Sorted } from "./geometry";
import type { MapNotam, NotamGeometry } from "./schema";

const EXCERPT_CHARS = 240;
const FIR_COLOR = "#d97706";
const NO_GEO_COLOR = "#94a3b8";

export const TABLE_STYLES = `
  table.notam-list { width: 100%; border-collapse: collapse; font-size: 9pt; margin-top: 12px; }
  table.notam-list th, table.notam-list td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
  table.notam-list th { background: #f1f5f9; color: #1e293b; font-weight: 600; text-transform: none; letter-spacing: 0; }
  table.notam-list td.mark span { display: inline-block; min-width: 22px; padding: 0 4px; line-height: 22px; border-radius: 11px; color: white; text-align: center; font-weight: bold; }
`;

function altitudeOf(geo: NotamGeometry | null): string {
  const bounds = geo?.altBounds;
  if (!bounds) return "";
  const text = (bound: typeof bounds.lower) => {
    if (!bound) return "—";
    return bound.unit === "FL"
      ? `FL${String(bound.value)}`
      : `${String(bound.value)} ${bound.unit} ${bound.ref}`;
  };
  return `${text(bounds.lower)} – ${text(bounds.upper)}`;
}

function validityOf(notam: MapNotam): string {
  const end = notam.isPermanent === true ? "PERM" : (notam.endUtc ?? undefined);
  if (notam.startUtc == null && end === undefined) return "";
  return `${notam.startUtc ?? "—"} – ${end ?? "—"}`;
}

function excerptOf(notam: MapNotam): string {
  const text = (notam.summary ?? notam.text).replace(/\s+/g, " ").trim();
  return text.length > EXCERPT_CHARS ? `${text.slice(0, EXCERPT_CHARS - 1)}…` : text;
}

function row(notam: MapNotam, mark: { label: string; color: string }, category: string): string {
  const cells = [
    notam.location ?? "",
    notam.id,
    notam.qcode ?? "",
    category,
    altitudeOf(notam.geo),
    validityOf(notam),
    excerptOf(notam),
  ];
  return `<tr><td class="mark"><span style="background:${mark.color}">${escapeHtml(mark.label)}</span></td>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`;
}

/** The table of all NOTAMs given. */
export function notamTable(sorted: Sorted): string {
  const mapped = sorted.mapped.map((placed: PlacedNotam) =>
    row(placed.notam, { label: String(placed.number), color: placed.color }, placed.category),
  );
  const firWide = sorted.firWide.map((notam) =>
    row(notam, { label: "FIR", color: FIR_COLOR }, notamCategory(notam)),
  );
  const unmapped = sorted.withoutGeometry.map((notam) =>
    row(notam, { label: "–", color: NO_GEO_COLOR }, notamCategory(notam)),
  );
  const head = [
    "#",
    "Location",
    "NOTAM",
    "Q-code",
    "Category",
    "Altitude",
    "Valid (UTC)",
    "Summary",
  ]
    .map((name) => `<th>${name}</th>`)
    .join("");
  return `<table class="notam-list"><thead><tr>${head}</tr></thead><tbody>${[...mapped, ...firWide, ...unmapped].join("")}</tbody></table>`;
}
