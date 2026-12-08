// HTML fragment for the charts, for embedding in a briefing or rendering on its own.

import { escapeHtml } from "../../../utils/escape-xml";
import type { ChartInput } from "./schema";

export interface RenderedChart extends ChartInput {
  imageSrc: string | null;
  note: string | null;
}

function chartHtml(chart: RenderedChart): string {
  const validity = chart.validTime
    ? `<span style="float: right; font-weight: normal; font-size: 0.9em;">Valid: ${escapeHtml(chart.validTime)}</span>`
    : "";
  const image = chart.imageSrc
    ? `<img src="${escapeHtml(chart.imageSrc)}" alt="${escapeHtml(chart.title)}" style="max-width: 100%; max-height: 280px; width: auto; height: auto; object-fit: contain; border: 1px solid #ccc;" />`
    : `<p style="color: #666;">Chart not embedded (${escapeHtml(chart.note ?? "unavailable")}). <a href="${escapeHtml(chart.url)}">Open the chart</a></p>`;
  const caption = chart.description
    ? `<div class="chart-description" style="padding: 8px; font-size: 0.9em; color: #666; border: 1px solid #dee2e6; border-top: none;">${escapeHtml(chart.description)}</div>`
    : "";
  const source = chart.source
    ? `<div class="chart-source" style="padding: 4px 8px; font-size: 0.8em; color: #999; text-align: right;">Source: ${escapeHtml(chart.source)}</div>`
    : "";
  return `
    <div class="chart-container" style="margin-bottom: 24px; page-break-inside: avoid; max-width: 170mm;">
      <div class="chart-header" style="background: #1e3a5f; color: white; padding: 8px 12px; font-weight: 600;">${escapeHtml(chart.title)}${validity}</div>
      <div class="chart-image" style="text-align: center; padding: 8px; background: #f8f9fa; border: 1px solid #dee2e6; overflow: hidden;">${image}</div>
      ${caption}${source}
    </div>`;
}

export function chartsHtml(charts: readonly RenderedChart[]): string {
  return charts.map(chartHtml).join("");
}
