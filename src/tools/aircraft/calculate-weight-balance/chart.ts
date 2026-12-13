// SVG of the CG envelope with the loading conditions plotted (weight vs CG arm).

import { escapeXml } from "../../../utils/escape-xml";
import { envelopeOutline } from "./envelope";
import type { LoadingCondition } from "./logic";
import type { AircraftProfile, EnvelopePoint } from "./schema";

/** A loading condition whose CG is known. */
type Plotted = LoadingCondition & { cgIn: number };

const WIDTH = 560;
const HEIGHT = 380;
const MARGIN = { left: 64, right: 20, top: 20, bottom: 48 };
const COLORS = { takeoff: "#1d4ed8", landing: "#15803d", zero_fuel: "#b45309" } as const;

interface Scale {
  x: (armIn: number) => number;
  y: (weightLbs: number) => number;
  arms: [number, number];
  weights: [number, number];
}

function scaleFor(
  profile: AircraftProfile,
  envelope: readonly EnvelopePoint[],
  conditions: readonly Plotted[],
): Scale {
  const outline = envelopeOutline(envelope);
  const arms = [...outline.map((point) => point.armIn), ...conditions.map((item) => item.cgIn)];
  const weights = [
    ...outline.map((point) => point.weightLbs),
    ...conditions.map((item) => item.weightLbs),
    profile.maxTakeoffWeightLbs,
  ];
  const armSpan: [number, number] = [Math.min(...arms) - 2, Math.max(...arms) + 2];
  const pad = (Math.max(...weights) - Math.min(...weights)) * 0.08 || 100;
  const weightSpan: [number, number] = [Math.min(...weights) - pad, Math.max(...weights) + pad];
  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  return {
    x: (armIn) => MARGIN.left + ((armIn - armSpan[0]) / (armSpan[1] - armSpan[0])) * plotWidth,
    y: (weightLbs) =>
      MARGIN.top + (1 - (weightLbs - weightSpan[0]) / (weightSpan[1] - weightSpan[0])) * plotHeight,
    arms: armSpan,
    weights: weightSpan,
  };
}

function axes(scale: Scale): string {
  const bottom = HEIGHT - MARGIN.bottom;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const armTicks = ticks.map((t) => scale.arms[0] + t * (scale.arms[1] - scale.arms[0]));
  const weightTicks = ticks.map(
    (t) => scale.weights[0] + t * (scale.weights[1] - scale.weights[0]),
  );
  return [
    `<line x1="${String(MARGIN.left)}" y1="${String(bottom)}" x2="${String(WIDTH - MARGIN.right)}" y2="${String(bottom)}" stroke="#64748b"/>`,
    `<line x1="${String(MARGIN.left)}" y1="${String(MARGIN.top)}" x2="${String(MARGIN.left)}" y2="${String(bottom)}" stroke="#64748b"/>`,
    ...armTicks.map(
      (armIn) =>
        `<text x="${scale.x(armIn).toFixed(1)}" y="${String(bottom + 16)}" font-size="11" text-anchor="middle">${armIn.toFixed(1)}</text>`,
    ),
    ...weightTicks.map(
      (weightLbs) =>
        `<text x="${String(MARGIN.left - 6)}" y="${(scale.y(weightLbs) + 4).toFixed(1)}" font-size="11" text-anchor="end">${weightLbs.toFixed(0)}</text>`,
    ),
    `<text x="${String((MARGIN.left + WIDTH - MARGIN.right) / 2)}" y="${String(HEIGHT - 8)}" font-size="12" text-anchor="middle">CG, inches aft of datum</text>`,
    `<text x="14" y="${String(HEIGHT / 2)}" font-size="12" text-anchor="middle" transform="rotate(-90 14 ${String(HEIGHT / 2)})">Weight, lbs</text>`,
  ].join("");
}

function markers(scale: Scale, conditions: readonly Plotted[]): string {
  const path = conditions
    .map((item) => `${scale.x(item.cgIn).toFixed(1)},${scale.y(item.weightLbs).toFixed(1)}`)
    .join(" ");
  const dots = conditions.map((item) => {
    const label = escapeXml(`${item.condition.replace("_", " ")} ${String(item.cgIn)} in`);
    return (
      `<circle cx="${scale.x(item.cgIn).toFixed(1)}" cy="${scale.y(item.weightLbs).toFixed(1)}" r="5" fill="${COLORS[item.condition]}"/>` +
      `<text x="${(scale.x(item.cgIn) + 8).toFixed(1)}" y="${(scale.y(item.weightLbs) - 6).toFixed(1)}" font-size="11" fill="${COLORS[item.condition]}">${label}</text>`
    );
  });
  return `<polyline points="${path}" fill="none" stroke="#94a3b8" stroke-dasharray="4 3"/>${dots.join("")}`;
}

/**
 * The envelope polygon, the maximum takeoff weight line and the takeoff / landing / zero-fuel points;
 * empty when the CG was not checked (no envelope, or an unknown arm).
 */
export function envelopeChartSvg(
  profile: AircraftProfile,
  conditions: readonly LoadingCondition[],
): string {
  const envelope = profile.cgEnvelope;
  const plotted = conditions.filter((item): item is Plotted => item.cgIn !== null);
  if (!envelope || plotted.length !== conditions.length) return "";
  const scale = scaleFor(profile, envelope, plotted);
  const outline = envelopeOutline(envelope)
    .map((point) => `${scale.x(point.armIn).toFixed(1)},${scale.y(point.weightLbs).toFixed(1)}`)
    .join(" ");
  const mtowY = scale.y(profile.maxTakeoffWeightLbs).toFixed(1);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(WIDTH)} ${String(HEIGHT)}" width="${String(WIDTH)}" height="${String(HEIGHT)}" font-family="Inter, Arial, sans-serif" role="img" aria-label="${escapeXml(`${profile.name} CG envelope`)}">` +
    `<rect width="${String(WIDTH)}" height="${String(HEIGHT)}" fill="#ffffff"/>` +
    axes(scale) +
    `<polygon points="${outline}" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1.5"/>` +
    `<line x1="${String(MARGIN.left)}" y1="${mtowY}" x2="${String(WIDTH - MARGIN.right)}" y2="${mtowY}" stroke="#dc2626" stroke-dasharray="6 4"/>` +
    `<text x="${String(WIDTH - MARGIN.right - 4)}" y="${(Number(mtowY) - 4).toFixed(1)}" font-size="11" fill="#dc2626" text-anchor="end">MTOW ${String(profile.maxTakeoffWeightLbs)} lbs</text>` +
    markers(scale, plotted) +
    `</svg>`
  );
}
