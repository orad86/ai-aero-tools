// The `metadata` block of every navigation tool: where its data came from and how old it is.

import { dataProvenance, type DataProvenance, type DatasetId } from "../../../data/data-meta";
import { MAGNETIC_MODEL } from "../../../utils/magnetic/wmm";

export interface NavigationMetadata {
  /** One entry per bundled dataset used, with build date, AIRAC cycle and a staleness warning. */
  sources: DataProvenance[];
  magneticModel: string;
}

export function navigationMetadata(datasets: readonly DatasetId[]): NavigationMetadata {
  return {
    sources: datasets.map((dataset) => dataProvenance(dataset)),
    magneticModel: MAGNETIC_MODEL,
  };
}

/** Staleness warnings of the datasets, for a tool's `notes`, so they are not missed. */
export function staleDataNotes(metadata: NavigationMetadata): string[] {
  return metadata.sources.flatMap((source) =>
    source.staleData ? [`${source.dataSource}: ${source.staleData.warning}`] : [],
  );
}
