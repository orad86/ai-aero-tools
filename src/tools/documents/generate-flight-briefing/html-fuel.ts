// The briefing's fuel section: check_flight_compliance's figures and verdict when given, else the fuel
// along the nav log (given or computed), with the time each quantity lasts at the cruise fuel flow.

import { escapeHtml } from "../../../utils/escape-xml";
import { generateAlert, generateStatusBadge } from "../../../utils/html-templates";
import { minutesToHhmm } from "../shared/icao-message";
import type { BriefingCompliance } from "./schema";

/** Fuel figures along the nav log, lbs. */
export interface FuelFigures {
  tripLbs?: number | null;
  contingencyLbs?: number | null;
  alternateLbs?: number | null;
  finalReserveLbs?: number | null;
  requiredLbs?: number | null;
  onboardLbs?: number | null;
  extraLbs?: number | null;
}

type Value = number | null | undefined;

const lbsText = (value: number) => `${String(Math.round(value))} lbs`;

function fuelRow(
  label: string,
  value: Value,
  options: { flowPph?: number | null; isBold?: boolean } = {},
) {
  if (value === null || value === undefined) return "";
  const { flowPph, isBold = false } = options;
  const time = flowPph ? minutesToHhmm(Math.round((value / flowPph) * 60)) : "";
  return `<tr${isBold ? ' class="bold"' : ""}><td>${escapeHtml(label)}</td><td class="num">${escapeHtml(time)}</td><td class="num">${escapeHtml(lbsText(value))}</td></tr>`;
}

const table = (rows: string[]) =>
  `<table><tr><th>Fuel item</th><th>Time (HHMM)</th><th>Quantity</th></tr>${rows.join("")}</table>`;

function complianceBanner(compliance: BriefingCompliance): string {
  const failed = compliance.checks
    .filter((check) => check.status === "fail")
    .map(
      (check) =>
        `${check.regulation ?? "Check"}: ${check.details ?? check.description ?? "not met"}`,
    );
  return compliance.isCompliant
    ? generateStatusBadge("COMPLIANT (check_flight_compliance)", "success")
    : generateAlert({
        title: "NOT COMPLIANT",
        items: failed.length > 0 ? failed : ["See check_flight_compliance checks."],
        type: "danger",
      });
}

function complianceFuel(compliance: BriefingCompliance): string {
  const fuel = compliance.fuel;
  const reserve =
    fuel?.reserveMin === undefined
      ? "Final reserve"
      : `Final reserve (${String(fuel.reserveMin)} min)`;
  const rows = fuel
    ? [
        fuel.taxiLbs === 0 ? "" : fuelRow("Taxi", fuel.taxiLbs),
        fuelRow("Trip", fuel.tripLbs),
        fuelRow("Contingency", fuel.contingencyLbs),
        fuelRow("Alternate", fuel.alternateLbs),
        fuelRow("Holding", fuel.holdingLbs),
        fuelRow(reserve, fuel.reserveLbs),
        fuelRow("Minimum required", fuel.totalLbs, { isBold: true }),
        compliance.fuelDeficitLbs
          ? fuelRow("Deficit", compliance.fuelDeficitLbs, { isBold: true })
          : "",
      ]
    : [];
  return `${complianceBanner(compliance)}
  ${rows.length > 0 ? table(rows) : ""}
  ${generateAlert({ title: "Warnings", items: compliance.warnings, type: "warning" })}
  ${generateAlert({ title: "Notes", items: compliance.notes, type: "info" })}`;
}

function navLogFuel(fuel: FuelFigures, flowPph: number | null): string {
  const extra = fuel.extraLbs;
  const options = { flowPph };
  const shortfall =
    extra === null || extra === undefined
      ? ""
      : fuelRow(extra < 0 ? "Short by" : "Extra", Math.abs(extra), { flowPph, isBold: true });
  const missing = [
    fuel.contingencyLbs === null ? "contingency" : "",
    fuel.finalReserveLbs === null ? "final reserve" : "",
    fuel.onboardLbs === null ? "fuel on board" : "",
  ].filter(Boolean);
  return `${table([
    fuelRow("Trip", fuel.tripLbs, options),
    fuelRow("Contingency", fuel.contingencyLbs, options),
    fuelRow("Alternate", fuel.alternateLbs, options),
    fuelRow("Final reserve", fuel.finalReserveLbs, options),
    fuelRow("Minimum required", fuel.requiredLbs, { flowPph, isBold: true }),
    fuelRow("On board", fuel.onboardLbs, { flowPph, isBold: true }),
    shortfall,
  ])}
  ${missing.length > 0 ? `<p class="muted">Not given: ${escapeHtml(missing.join(", "))} (see fuelPlan).</p>` : ""}`;
}

/** Fuel from check_flight_compliance when given (with its verdict), else from the nav log. */
export function fuelBlock(
  compliance: BriefingCompliance | undefined,
  fuel: FuelFigures | null,
  flowPph: number | null,
): string {
  if (compliance)
    return `${complianceFuel(compliance)}<p class="muted">Source: check_flight_compliance.</p>`;
  if (fuel)
    return `${navLogFuel(fuel, flowPph)}<p class="muted">Source: the navigation log (no regulatory check).</p>`;
  return "";
}
