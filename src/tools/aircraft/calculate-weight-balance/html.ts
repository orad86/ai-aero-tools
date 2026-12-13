// The weight-and-balance report as a complete HTML document (formattedHtml).

import { escapeHtml } from "../../../utils/escape-xml";
import {
  formatNumber,
  generateAlert,
  generateHtmlDocument,
  generateStatusBadge,
  generateSummaryCard,
} from "../../../utils/html-templates";
import type { WeightBalanceResult } from "./logic";

function summary(result: WeightBalanceResult): string {
  const takeoff = result.conditions.find((item) => item.condition === "takeoff");
  const landing = result.conditions.find((item) => item.condition === "landing");
  const limits = (item: typeof takeoff) =>
    item?.forwardLimitIn != null
      ? `Limits ${formatNumber(item.forwardLimitIn, 2)}-${formatNumber(item.aftLimitIn, 2)} in`
      : "";
  const cg = (value: number | null) =>
    !result.isCgChecked ? "Not checked" : value === null ? "N/A" : `${formatNumber(value, 2)} in`;
  return `
  <div class="summary-grid">
    ${generateSummaryCard({ label: "Ramp weight", value: `${formatNumber(result.rampWeightLbs)} lbs` })}
    ${generateSummaryCard({ label: "Takeoff weight", value: `${formatNumber(result.takeoffWeightLbs)} lbs` })}
    ${generateSummaryCard({ label: "Takeoff CG", value: cg(result.takeoffCgIn), subtext: limits(takeoff) })}
    ${generateSummaryCard({ label: "Landing CG", value: cg(result.landingCgIn), subtext: limits(landing) })}
  </div>`;
}

function loadTable(result: WeightBalanceResult): string {
  const rows = result.loads
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.item)}</td><td class="num">${formatNumber(item.weightLbs, 1)}</td>` +
        `<td class="num">${formatNumber(item.armIn, 2)}</td><td class="num">${formatNumber(item.momentLbIn)}</td></tr>`,
    )
    .join("");
  return `
  <h2>Loading</h2>
  <table>
    <thead><tr><th>Item</th><th class="num">Weight (lbs)</th><th class="num">Arm (in)</th><th class="num">Moment (lb-in)</th></tr></thead>
    <tbody>${rows}
      <tr><td><strong>Takeoff</strong></td><td class="num"><strong>${formatNumber(result.takeoffWeightLbs, 1)}</strong></td>
      <td class="num"><strong>${formatNumber(result.takeoffCgIn, 2)}</strong></td><td class="num"><strong>${formatNumber(result.totalMomentLbIn)}</strong></td></tr>
    </tbody>
  </table>`;
}

function checkTable(result: WeightBalanceResult): string {
  const rows = result.checks
    .map(
      (check) =>
        `<tr><td>${escapeHtml(check.name)}</td><td>${check.status === "pass" ? "✓ pass" : "✗ fail"}</td><td>${escapeHtml(check.details)}</td></tr>`,
    )
    .join("");
  return `
  <h2>Checks</h2>
  <table><thead><tr><th>Check</th><th>Result</th><th>Details</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** The report: status, summary, loading table, checks, envelope chart and the data source. */
export function weightBalanceHtml(result: WeightBalanceResult, chartSvg: string): string {
  const status = !result.isWithinLimits
    ? "OUT OF LIMITS"
    : result.isCgChecked
      ? "WITHIN LIMITS"
      : "WEIGHTS WITHIN LIMITS, CG NOT CHECKED";
  const content = `
  ${generateStatusBadge(status, !result.isWithinLimits ? "danger" : result.isCgChecked ? "success" : "warning")}
  ${summary(result)}
  ${generateAlert({ title: "Limits exceeded", items: result.warnings, type: "danger" })}
  ${generateAlert({ title: "Check", items: result.notes, type: "warning" })}
  ${loadTable(result)}
  ${checkTable(result)}
  ${
    chartSvg
      ? `<h2>CG envelope</h2>
  <div class="chart">${chartSvg}</div>`
      : ""
  }
  ${result.aircraft.source ? `<p class="source"><strong>Data:</strong> ${escapeHtml(result.aircraft.source)}</p>` : ""}`;
  return generateHtmlDocument({
    title: "Weight & Balance",
    subtitle: result.aircraft.name,
    content,
    disclaimer:
      "Planning aid only, not for operational use. Verify against the aircraft's POH/AFM and its own weight and balance record before flight.",
  });
}
