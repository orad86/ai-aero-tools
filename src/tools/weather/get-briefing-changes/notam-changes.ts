// NOTAMs against the IDs of an earlier run: the sources give no issue time, so a new NOTAM can only
// be told by its ID. IDs repeat between states, so each is keyed with its location, "LLBG A1234/26".

import {
  filterByFlight,
  flightContext,
  type DroppedNotam,
  type FlightContext,
} from "../../airspace/get-notams/flight-filter";
import type { Notam } from "../../airspace/get-notams/normalize";
import { byImportance, categorized, type CategorizedNotam } from "../../airspace/get-notams/shape";
import { loadNotams, type LoadedNotams, type SourceName } from "../../airspace/get-notams/sources";
import type { GetBriefingChangesInput, PreviousNotams } from "./schema";
import type { Unavailable } from "./types";

/** Without geo; replacesId is the NOTAM a NOTAMR replaces. */
export type NewNotam = Omit<CategorizedNotam, "geo"> & { replacesId: string | null };

export interface NotamChanges {
  /** Locations with an earlier entry in previousNotams and an answer now. */
  comparedIcaos: string[];
  new: NewNotam[];
  newCount: number;
  isTruncated: boolean;
  /** With flight only: new NOTAMs that can't match it. */
  newDropped: DroppedNotam[];
  /** "LOCATION ID" of those no longer listed: expired, cancelled or replaced. */
  gone: string[];
}

export interface NotamComparison {
  changes: NotamChanges;
  notamIds: PreviousNotams[];
  unavailable: Unavailable[];
  notes: string[];
}

interface Answer {
  icao: string;
  loaded: LoadedNotams | null;
  /** Why loaded is null. */
  failure: string;
  previous: PreviousNotams | undefined;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const keyOf = (icao: string, notam: Notam) => `${notam.location ?? icao} ${notam.id}`;

const REPLACES = /\bNOTAMR\s+([A-Z]\d{4}\/\d{2})\b/;

function newNotamOf({ geo: _geo, ...notam }: CategorizedNotam): NewNotam {
  return { ...notam, replacesId: REPLACES.exec(notam.text)?.[1] ?? null };
}

async function answersFor(
  input: GetBriefingChangesInput,
  flight: FlightContext | null,
): Promise<Answer[]> {
  const icaos = [...new Set([...input.icaos, ...(input.firIcaos ?? [])])];
  const { preferredSource } = input;
  const untilMs = flight?.path.period.toMs;
  return Promise.all(
    icaos.map(async (icao): Promise<Answer> => {
      const previous = input.previousNotams?.find((entry) => entry.icao === icao);
      try {
        const query = { icao, preferredSource, untilMs, isCacheSkipped: true };
        return { icao, loaded: await loadNotams(query), failure: "", previous };
      } catch (error) {
        return { icao, loaded: null, failure: reasonOf(error), previous };
      }
    }),
  );
}

interface Listed {
  notam: Notam;
  /** The locations whose answers hold it: an airport's answer includes its FIR's NOTAMs. */
  icaos: string[];
}

/** Every NOTAM once. */
function byKey(answers: Answer[]): Map<string, Listed> {
  const found = new Map<string, Listed>();
  for (const { icao, loaded } of answers) {
    for (const notam of loaded?.notams ?? []) {
      const key = keyOf(icao, notam);
      const known = found.get(key);
      if (known) known.icaos.push(icao);
      else found.set(key, { notam, icaos: [icao] });
    }
  }
  return found;
}

const hasNewSource = ({ loaded, previous }: Answer): boolean =>
  previous?.source !== undefined && loaded !== null && previous.source !== loaded.source;

/** IDs that are gone, only where the answer is complete and from the same source as before. */
function goneFrom(answers: Answer[], current: ReadonlyMap<string, unknown>): string[] {
  const gone = answers
    .filter((answer) => answer.loaded?.isPossiblyIncomplete === false && !hasNewSource(answer))
    .flatMap(({ previous }) => previous?.ids ?? [])
    .filter((key) => !current.has(key));
  return [...new Set(gone)];
}

/** What a later call compares against, each ID once under the first location that returned it. A failed or incomplete answer keeps the earlier IDs. */
function idsForNextRun(answers: Answer[], current: ReadonlyMap<string, Listed>): PreviousNotams[] {
  const idsOf = new Map<string, string[]>(answers.map(({ icao }) => [icao, []]));
  for (const [key, { icaos }] of current) idsOf.get(icaos[0] ?? "")?.push(key);
  return answers.flatMap(({ icao, loaded, previous }): PreviousNotams[] => {
    if (!loaded) return previous ? [previous] : [];
    const ids = idsOf.get(icao) ?? [];
    const kept = loaded.isPossiblyIncomplete ? (previous?.ids ?? []) : [];
    const carried = kept.filter((key) => !current.has(key));
    return [{ icao, ids: [...ids, ...carried], source: loaded.source }];
  });
}

const listed = (answers: Answer[]) => answers.map(({ icao }) => icao).join(", ");

function comparisonNotes(answers: Answer[]): string[] {
  const loaded = answers.filter((answer) => answer.loaded);
  const first = loaded.filter(({ previous }) => !previous);
  const moved = loaded.filter(hasNewSource);
  const sources = [
    ...new Set(moved.map(({ loaded: answer }): SourceName | undefined => answer?.source)),
  ];
  return [
    ...(first.length > 0
      ? [
          `NOTAMs of ${listed(first)} were not compared: previousNotams has no entry for them. Their IDs are in notamIds, which a later call takes as previousNotams.`,
        ]
      : []),
    ...(moved.length > 0
      ? [
          `NOTAMs of ${listed(moved)} now come from ${sources.join(", ")}, another source than before: some "new" ones may only be new to this source, and none is reported gone.`,
        ]
      : []),
    ...new Set(loaded.flatMap(({ loaded: answer }) => answer?.notes ?? [])),
  ];
}

function unavailableFrom(answers: Answer[]): Unavailable[] {
  return answers.flatMap(({ icao, loaded, failure }) => {
    if (!loaded) return [{ source: `NOTAMs ${icao}`, reason: failure }];
    return loaded.isPossiblyIncomplete
      ? [{ source: `NOTAMs ${icao}`, reason: `incomplete answer: ${loaded.notes.join(" ")}` }]
      : [];
  });
}

/** The new NOTAMs, those the flight filter drops apart, most relevant first and capped. */
function newNotams(appeared: CategorizedNotam[], flight: FlightContext | null, limit: number) {
  const filtered = flight ? filterByFlight(appeared, flight) : null;
  const kept = [...(filtered?.kept ?? appeared)].sort(byImportance);
  const shown = kept.slice(0, limit);
  const isTruncated = shown.length < kept.length;
  return {
    changes: {
      new: shown.map(newNotamOf),
      newCount: kept.length,
      isTruncated,
      newDropped: filtered?.dropped ?? [],
    },
    notes: [
      ...(flight && filtered && appeared.length > 0
        ? [
            `${String(filtered.dropped.length)} of ${String(appeared.length)} new NOTAMs can't match the flight: see newDropped.`,
            ...flight.notes,
          ]
        : []),
      ...(isTruncated
        ? [
            `Showing the first ${String(shown.length)} of ${String(kept.length)} new NOTAMs, most relevant first: raise maxResults to see the rest. notamIds holds them all.`,
          ]
        : []),
    ],
  };
}

export async function compareNotams(input: GetBriefingChangesInput): Promise<NotamComparison> {
  const flight = input.flight ? await flightContext(input.icaos, input.flight) : null;
  const answers = await answersFor(input, flight);
  const current = byKey(answers);
  const known = new Set((input.previousNotams ?? []).flatMap(({ ids }) => ids));
  const compared = new Set(
    answers.filter(({ loaded, previous }) => loaded && previous).map(({ icao }) => icao),
  );
  const appeared = [...current]
    .filter(([key, { icaos }]) => !known.has(key) && icaos.some((icao) => compared.has(icao)))
    .map(([, { notam }]) => categorized(notam));
  const { changes, notes } = newNotams(appeared, flight, input.maxResults);
  return {
    changes: { comparedIcaos: [...compared], ...changes, gone: goneFrom(answers, current) },
    notamIds: idsForNextRun(answers, current),
    unavailable: unavailableFrom(answers),
    notes: [...comparisonNotes(answers), ...notes],
  };
}
