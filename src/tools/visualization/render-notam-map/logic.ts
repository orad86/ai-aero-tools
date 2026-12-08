// render_notam_map: NOTAM geometry (Q-line circles, E) polygons) on a map, with the list.

import type { NotamCategory } from "../../../utils/notam/notam-category";
import { renderBasemap, type BasemapInfo } from "../shared/basemap";
import { renderPage } from "../shared/page";
import { fitView } from "../shared/view";
import { notamMapSvg } from "./draw";
import { extentPoints, sortNotams, type Sorted } from "./geometry";
import type { RenderNotamMapInput } from "./schema";
import { TABLE_STYLES, notamTable } from "./table";

const PADDING_PX = 30;

export interface NotamMapResult {
  /** The map; "" when no NOTAM has geometry to draw. */
  svg: string;
  /** A page with the map and the list of every NOTAM given. */
  html: string;
  mappedCount: number;
  firWideCount: number;
  withoutGeometryCount: number;
  /** Mapped NOTAMs by category (critical / operational / informational). */
  byCategory: Record<NotamCategory, number>;
  basemap: BasemapInfo | null;
  notes: string[];
}

function categoryCounts(sorted: Sorted): Record<NotamCategory, number> {
  const counts: Record<NotamCategory, number> = { critical: 0, operational: 0, informational: 0 };
  for (const placed of sorted.mapped) counts[placed.category] += 1;
  return counts;
}

function notesOf(sorted: Sorted): string[] {
  const notes = [
    "Categories follow the ICAO NOTAM code (Doc 8126): critical when a runway, aerodrome, rescue service, fuel, ILS or navaid is out of use; informational for checklists; operational otherwise.",
  ];
  if (sorted.firWide.length > 0)
    notes.push(
      `${String(sorted.firWide.length)} FIR-wide NOTAM(s) are listed but not drawn; includeFirWide marks their centres on the map.`,
    );
  if (sorted.withoutGeometry.length > 0)
    notes.push(
      `${String(sorted.withoutGeometry.length)} NOTAM(s) have no geometry; they are listed only.`,
    );
  if (sorted.mapped.length === 0)
    notes.push("No NOTAM has geometry to draw; the page lists them only.");
  return notes;
}

async function mapOf(input: RenderNotamMapInput, sorted: Sorted) {
  if (sorted.mapped.length === 0) return { svg: "", basemap: null };
  const view = fitView(
    sorted.mapped.flatMap((placed) => extentPoints(placed.geo)),
    { widthPx: input.widthPx, heightPx: input.heightPx, paddingPx: PADDING_PX },
  );
  const basemap = input.includeBasemap ? await renderBasemap(view) : null;
  const svg = notamMapSvg(view, sorted.mapped, {
    basemapSvg: basemap?.svg ?? "",
    colorBy: input.colorBy,
  });
  return { svg, basemap };
}

/** The map, the page and the counts. */
export async function renderNotamMap(input: RenderNotamMapInput): Promise<NotamMapResult> {
  const sorted = sortNotams(input);
  const { svg, basemap } = await mapOf(input, sorted);
  const title = input.title ?? "NOTAM Map";
  return {
    svg,
    html: renderPage({ title, svg, after: notamTable(sorted), additionalStyles: TABLE_STYLES }),
    mappedCount: sorted.mapped.length,
    firWideCount: sorted.firWide.length,
    withoutGeometryCount: sorted.withoutGeometry.length,
    byCategory: categoryCounts(sorted),
    basemap: basemap
      ? {
          tileCount: basemap.tileCount,
          isEmbedded: basemap.isEmbedded,
          failedTileCount: basemap.failedTileCount,
        }
      : null,
    notes: [...notesOf(sorted), ...(basemap?.notes ?? [])],
  };
}
