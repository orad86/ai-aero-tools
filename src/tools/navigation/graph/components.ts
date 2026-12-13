// Connected components of the bundled airway graph. The snapshot is fragmented (in the US, 965
// pieces): the fix nearest an airport can sit in a piece of a handful of fixes, from which no path
// leads anywhere. Routing anchors each end in a component the other end can reach.
// Every edge has its reverse in the graph, so following edges forward finds the whole component.
// Callers must await loadAirwayGraph() (src/data/loaders.ts) first.

import type { AirwayGraph } from "../../../data/airway-graph";
import { getAirwayGraph } from "../../../data/loaders";

interface Labels {
  /** Component id of each fix that has an airway. */
  ids: Map<string, number>;
  /** Number of fixes in each component, by id. */
  sizes: number[];
}

let cache: { graph: AirwayGraph; labels: Labels } | undefined;

/** Labels every fix reachable from `start` with `id`; returns how many there were. */
function fill(graph: AirwayGraph, start: string, label: { id: number; ids: Map<string, number> }) {
  const stack = [start];
  label.ids.set(start, label.id);
  let size = 0;
  for (let fix = stack.pop(); fix !== undefined; fix = stack.pop()) {
    size += 1;
    for (const edge of graph.edges[fix] ?? []) {
      if (label.ids.has(edge.to)) continue;
      label.ids.set(edge.to, label.id);
      stack.push(edge.to);
    }
  }
  return size;
}

function label(graph: AirwayGraph): Labels {
  const ids = new Map<string, number>();
  const sizes: number[] = [];
  for (const start of Object.keys(graph.edges)) {
    if (!ids.has(start)) sizes.push(fill(graph, start, { id: sizes.length, ids }));
  }
  return { ids, sizes };
}

function labels(): Labels {
  const graph = getAirwayGraph();
  if (cache?.graph !== graph) cache = { graph, labels: label(graph) };
  return cache.labels;
}

/** The component id of a fix, or null when the fix has no airway. Labelled once per loaded graph. */
export function componentOf(fix: string): number | null {
  return labels().ids.get(fix) ?? null;
}

/** Number of fixes in the component of `fix` (0 when the fix has no airway). */
export function componentSize(fix: string): number {
  const id = componentOf(fix);
  return id === null ? 0 : (labels().sizes[id] ?? 0);
}
