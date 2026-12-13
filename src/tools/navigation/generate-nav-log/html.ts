// The nav log as a complete HTML document (formattedHtml): one table, the alternate below the main
// route, and the fuel summary.

import { escapeHtml } from "../../../utils/escape-xml";
import {
  formatNumber,
  formatTime,
  generateAlert,
  generateHtmlDocument,
  generateSummaryCard,
} from "../../../utils/html-templates";
import type { FuelSummary, NavLogResult, NavLogRoute } from "./logic";
import type { NavLogLeg } from "./plan";

const COLUMNS = [
  "FROM",
  "TO",
  "VIA",
  "ALT",
  "MC",
  "MH",
  "WIND",
  "WC",
  "TAS",
  "GS",
  "OAT",
  "ISA",
  "DIST",
  "REM",
  "ETE",
  "ETO",
  "FUEL",
  "EFOB",
] as const;

const dash = (value: string | null) => value ?? "-";
const degrees = (value: number | null) =>
  value === null ? "-" : `${String(value).padStart(3, "0")}°`;
const signed = (value: number | null, plus: string, minus: string) =>
  value === null ? "-" : `${value >= 0 ? plus : minus}${String(Math.abs(value))}`;

/** Altitude in feet: the transition altitude varies by country, so no flight levels are assumed. */
const altitude = (feet: number): string => `${formatNumber(feet)} ft`;

const DAY_MS = 86_400_000;

/** ETO as HH:MM UTC, with +1, +2 … once past the departure's UTC date. */
function etoText(etoUtc: string | null, departureTimeUtc: string | null): string {
  if (!etoUtc) return "-";
  const time = etoUtc.slice(11, 16);
  if (!departureTimeUtc) return time;
  const departureDay = Date.parse(new Date(departureTimeUtc).toISOString().slice(0, 10));
  const days = Math.round((Date.parse(etoUtc.slice(0, 10)) - departureDay) / DAY_MS);
  return days > 0 ? `${time}+${String(days)}` : time;
}

function legCells(leg: NavLogLeg, departureTimeUtc: string | null): string[] {
  const wind =
    leg.windDirectionDeg === null || leg.windSpeedKt === null
      ? null
      : `${String(leg.windDirectionDeg).padStart(3, "0")}/${String(leg.windSpeedKt)}`;
  return [
    leg.from,
    leg.to,
    leg.via,
    altitude(leg.altitudeFt),
    degrees(leg.magneticCourseDeg),
    degrees(leg.magneticHeadingDeg),
    dash(wind),
    signed(leg.windComponentKt, "P", "M"),
    String(leg.tasKt),
    String(leg.groundSpeedKt),
    leg.oatC === null ? "-" : String(leg.oatC),
    signed(leg.isaDeviationC, "+", "-"),
    formatNumber(leg.distanceNm, 1),
    formatNumber(leg.remainingDistanceNm, 1),
    formatTime(leg.eteMin),
    etoText(leg.etoUtc, departureTimeUtc),
    leg.fuelBurnLbs === null ? "-" : formatNumber(leg.fuelBurnLbs),
    leg.fuelRemainingLbs === null ? "-" : formatNumber(leg.fuelRemainingLbs),
  ];
}

const cells = (values: readonly string[]) =>
  values
    .map((value, index) => `<td${index > 2 ? ' class="num"' : ""}>${escapeHtml(value)}</td>`)
    .join("");

function legRow(leg: NavLogLeg, departureTimeUtc: string | null): string {
  const isMarker = leg.to === "TOC" || leg.to === "TOD";
  return `<tr${isMarker ? ' style="font-weight: 600;"' : ""}>${cells(legCells(leg, departureTimeUtc))}</tr>`;
}

function section(title: string, route: NavLogRoute, departureTimeUtc: string | null): string {
  const { totals } = route;
  const last = route.legs[route.legs.length - 1];
  const efob = last?.fuelRemainingLbs ?? null;
  return `
    <tbody>
      <tr style="background: #e8edf3; font-weight: 700;"><td colspan="${String(COLUMNS.length)}">${escapeHtml(title)}</td></tr>
      ${route.legs.map((leg) => legRow(leg, departureTimeUtc)).join("\n      ")}
      <tr style="font-weight: 700; border-top: 2px solid #333;">
        <td colspan="12">${escapeHtml("Totals")}</td>
        <td class="num">${formatNumber(totals.distanceNm, 1)}</td><td class="num">-</td>
        <td class="num">${escapeHtml(formatTime(totals.eteMin))}</td><td class="num">-</td>
        <td class="num">${totals.fuelBurnLbs === null ? "-" : formatNumber(totals.fuelBurnLbs)}</td>
        <td class="num">${efob === null ? "-" : formatNumber(efob)}</td>
      </tr>
    </tbody>`;
}

function fuelTable(fuel: FuelSummary | null): string {
  if (!fuel) return "";
  const rows: [string, number | null][] = [
    ["Trip", fuel.tripLbs],
    ["Contingency", fuel.contingencyLbs],
    ["Alternate", fuel.alternateLbs],
    ["Final reserve", fuel.finalReserveLbs],
    ["Required", fuel.requiredLbs],
    ["On board", fuel.onboardLbs],
    ["Extra", fuel.extraLbs],
  ];
  const body = rows
    .filter(([, value]) => value !== null)
    .map(
      ([label, value]) =>
        `<tr><td>${escapeHtml(label)}</td><td class="num">${formatNumber(value)} lbs</td></tr>`,
    )
    .join("");
  return `<h2>Fuel</h2><table style="max-width: 360px;"><tbody>${body}</tbody></table>`;
}

function summaryCards(result: NavLogResult): string {
  const { totals } = result;
  return `
  <div class="summary-grid">
    ${generateSummaryCard({ label: "Distance", value: `${formatNumber(totals.distanceNm, 1)} nm` })}
    ${generateSummaryCard({ label: "Time enroute", value: formatTime(totals.eteMin) })}
    ${generateSummaryCard({ label: "Average GS", value: `${String(totals.averageGroundSpeedKt)} kt` })}
    ${generateSummaryCard({
      label: "Trip fuel",
      value: totals.fuelBurnLbs === null ? "N/A" : `${formatNumber(totals.fuelBurnLbs)} lbs`,
    })}
  </div>`;
}

export function navLogHtml(result: NavLogResult): string {
  const header = COLUMNS.map(
    (column, index) => `<th${index > 2 ? ' class="num"' : ""}>${column}</th>`,
  ).join("");
  const alternate = result.alternate
    ? section(
        `Alternate: ${result.destination} to ${result.alternate.airport}`,
        result.alternate,
        result.departureTimeUtc,
      )
    : "";
  const { tasKt, fuelFlowPph, powerSetting } = result.cruise;
  const cruise = [
    altitude(result.cruiseAltitudeFt),
    powerSetting,
    `${String(tasKt)} kt TAS`,
    fuelFlowPph === null ? null : `${String(fuelFlowPph)} pph`,
  ]
    .filter((part): part is string => part !== null)
    .join(", ");
  const content = `
  ${summaryCards(result)}
  <p>${escapeHtml(`Route: ${result.routeString}`)}</p>
  <p>${escapeHtml(`Cruise: ${cruise}`)}</p>
  <table>
    <thead><tr>${header}</tr></thead>
    ${section(`${result.departure} to ${result.destination}`, result, result.departureTimeUtc)}${alternate}
  </table>
  ${fuelTable(result.fuel)}
  ${generateAlert({ title: "Notes", items: result.notes, type: "info" })}`;
  return generateHtmlDocument({
    title: "Navigation Log",
    subtitle: `${result.departure} → ${result.destination}`,
    meta: `${result.aircraftType ?? "Aircraft"} | Cruise ${cruise}`,
    content,
    documentType: "nav-log",
    disclaimer:
      "For planning only. Not for operational navigation: check every figure against current charts, the POH and the forecast.",
  });
}
