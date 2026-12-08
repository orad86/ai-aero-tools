// The sections the briefing computes itself when the caller passed no output for them: the nav log
// (with fuel), weight and balance, and the weather charts, from the aircraft type, date/time and route
// as the original ai-aero-tools did. Each is caught on its own: a section that cannot be computed stays
// in the document with what it needs, and every item the user could supply is listed in `missing`.

import { typicalCruiseFuelFlowPph } from "../../aircraft/typical-performance";
import type { CalculateWeightBalanceInput } from "../../aircraft/calculate-weight-balance/schema";
import { navLogHtml } from "../../navigation/generate-nav-log/html";
import { briefingCharts } from "./charts";
import type { FuelFigures } from "./html-fuel";
import type { MissingData } from "./missing";
import { cruiseAltitudeFt, departureTimeUtc, navLogNeeds, planNavLog } from "./nav-plan";
import type { BriefingSection, GenerateFlightBriefingInput } from "./schema";
import { briefingWeightBalance, completeLoading, loadingAsk, loadingFuelLbs } from "./weight";

type Input = GenerateFlightBriefingInput;
type Source = "given" | "computed";

export interface BriefingNavLogSection {
  formattedHtml: string;
  totals: { distanceNm: number; eteMin: number } | null;
  fuel: FuelFigures | null;
  /** Cruise fuel flow the log was planned with, pph (null when not known). */
  cruiseFuelFlowPph: number | null;
  source: Source;
}

export interface BriefingWeightBalanceSection {
  formattedHtml: string;
  isWithinLimits: boolean | null;
  takeoffWeightLbs: number | null;
  source: Source;
}

export interface ComputedSections {
  navLog: BriefingNavLogSection | null;
  weightBalance: BriefingWeightBalanceSection | null;
  weatherCharts: { formattedHtml: string; source: Source } | null;
  /** What each section without data needs. */
  needs: Partial<Record<BriefingSection, string>>;
  /** Data the user could supply: required for a section left out, optional where a default stood in. */
  missing: MissingData[];
  /** Notes shown at the top of a computed section (defaults used, route points skipped). */
  sectionNotes: Partial<Record<BriefingSection, string[]>>;
  notes: string[];
}

/** The caller's loading, completed from the aircraft type, or the reason it cannot be used. */
type ResolvedLoading = { loading: CalculateWeightBalanceInput } | { error: string } | null;

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function requireData(computed: ComputedSections, section: BriefingSection, ask: string): void {
  computed.needs[section] = ask;
  computed.missing.push({ section, ask, isRequired: true });
}

function resolveLoading(input: Input): ResolvedLoading {
  if (!input.loading) return null;
  try {
    return { loading: completeLoading(input.loading, input.flight.aircraftType) };
  } catch (error) {
    return { error: reasonOf(error) };
  }
}

/** Cruise fuel flow for the endurance: the power setting's, else the type's typical value. */
const cruiseFlowPph = (input: Input) =>
  input.performance?.cruise?.fuelFlowPph ?? typicalCruiseFuelFlowPph(input.flight.aircraftType);

/** Fuel on board for the nav log: the fuel plan's, else the loading's, else endurance × fuel flow. */
function fuelOnboardLbs(input: Input, loading: ResolvedLoading, notes: string[]) {
  const onboard = input.fuelPlan?.fuelOnboardLbs;
  if (onboard !== undefined) return onboard;
  if (loading && "loading" in loading) {
    notes.push("Fuel on board taken from loading.fuelGal.");
    return Math.round(loadingFuelLbs(loading.loading));
  }
  const enduranceMin = input.flight.supplementary?.enduranceMin;
  const flowPph = cruiseFlowPph(input);
  if (enduranceMin === undefined || flowPph === null) return undefined;
  notes.push("Fuel on board taken from the flight's endurance (E/) at the cruise fuel flow.");
  return Math.round((enduranceMin / 60) * flowPph);
}

function fuelAsks(input: Input, onboard: number | undefined): MissingData[] {
  const asks: MissingData[] = [];
  if (onboard === undefined)
    asks.push({
      section: "fuel",
      ask: "the fuel on board at takeoff (fuelPlan.fuelOnboardLbs, or loading.fuelGal)",
      isRequired: false,
    });
  const { flightRules, alternateIcao } = input.flight;
  const isIfr = flightRules === "I" || flightRules === "Y";
  if (isIfr && (!alternateIcao || alternateIcao === "ZZZZ"))
    asks.push({
      section: "fuel",
      ask: "the destination alternate aerodrome (flight.alternateIcao) for alternate fuel",
      isRequired: false,
    });
  return asks;
}

async function plannedNavLog(input: Input, loading: ResolvedLoading, computed: ComputedSections) {
  const onboardNotes: string[] = [];
  const onboard = fuelOnboardLbs(input, loading, onboardNotes);
  const options = { fuel: input.fuelPlan, performance: input.performance };
  const { result, notes, missing } = await planNavLog(input.flight, options, onboard);
  const hasFuel = result.fuel !== null;
  computed.missing.push(...missing, ...(hasFuel ? fuelAsks(input, onboard) : []));
  computed.notes.push(...onboardNotes, ...notes);
  computed.sectionNotes.nav_log = notes;
  computed.sectionNotes.fuel = onboardNotes;
  computed.navLog = {
    formattedHtml: navLogHtml(result),
    totals: result.totals,
    fuel: result.fuel,
    cruiseFuelFlowPph: result.cruise.fuelFlowPph,
    source: "computed",
  };
}

async function navLogSection(input: Input, loading: ResolvedLoading, computed: ComputedSections) {
  if (input.navLog) {
    const { formattedHtml, totals, fuel } = input.navLog;
    computed.navLog = {
      formattedHtml,
      totals: totals ?? null,
      fuel: fuel ?? null,
      cruiseFuelFlowPph: input.navLog.cruise?.fuelFlowPph ?? null,
      source: "given",
    };
    return;
  }
  const needs = navLogNeeds(input.flight, {
    fuel: input.fuelPlan,
    performance: input.performance,
  });
  if (needs) {
    requireData(computed, "nav_log", needs);
    return;
  }
  try {
    await plannedNavLog(input, loading, computed);
  } catch (error) {
    requireData(
      computed,
      "nav_log",
      `a route string the bundled data can plan (${reasonOf(error)}): its fixes, airways or coordinates`,
    );
  }
}

function weightBalanceAsks(input: Input, loading: CalculateWeightBalanceInput): MissingData[] {
  if (loading.aircraft !== undefined || input.loading?.emptyWeightLbs !== undefined) return [];
  return [
    {
      section: "weight_balance",
      ask: `the ${input.flight.aircraftType}'s basic empty weight and arm from its weight-and-balance report (loading.emptyWeightLbs, loading.emptyArmIn); a typical empty weight was used`,
      isRequired: false,
    },
  ];
}

function computedWeightBalance(
  input: Input,
  loading: CalculateWeightBalanceInput,
  computed: ComputedSections,
) {
  const tripFuel = computed.navLog?.fuel?.tripLbs ?? null;
  const { result, formattedHtml, notes } = briefingWeightBalance(loading, tripFuel);
  computed.missing.push(...weightBalanceAsks(input, loading));
  computed.notes.push(...notes);
  // the W&B document prints its own notes; the section box adds only the briefing's
  computed.sectionNotes.weight_balance = notes.filter((note) => !result.notes.includes(note));
  computed.weightBalance = {
    formattedHtml,
    isWithinLimits: result.isWithinLimits,
    takeoffWeightLbs: result.takeoffWeightLbs,
    source: "computed",
  };
}

function weightBalanceSection(input: Input, loading: ResolvedLoading, computed: ComputedSections) {
  if (input.weightBalance) {
    const { formattedHtml, isWithinLimits, takeoffWeightLbs } = input.weightBalance;
    computed.weightBalance = {
      formattedHtml,
      isWithinLimits: isWithinLimits ?? null,
      takeoffWeightLbs: takeoffWeightLbs ?? null,
      source: "given",
    };
    return;
  }
  const type = input.flight.aircraftType;
  if (!loading) {
    requireData(computed, "weight_balance", loadingAsk(type));
    return;
  }
  if ("error" in loading) {
    requireData(
      computed,
      "weight_balance",
      `a loading that fits the ${type} profile (${loading.error})`,
    );
    return;
  }
  try {
    computedWeightBalance(input, loading.loading, computed);
  } catch (error) {
    requireData(
      computed,
      "weight_balance",
      `a loading that fits the ${type} profile (${reasonOf(error)})`,
    );
  }
}

async function chartsSection(input: Input, computed: ComputedSections, now: Date): Promise<void> {
  if (input.weatherCharts) {
    computed.weatherCharts = { formattedHtml: input.weatherCharts.formattedHtml, source: "given" };
    return;
  }
  const departure = departureTimeUtc(input.flight);
  const altitudeFt = cruiseAltitudeFt(input.flight.cruiseLevel);
  try {
    const charts = await briefingCharts(input.flight, {
      time: departure ? new Date(departure) : now,
      flightLevel: altitudeFt === null ? null : Math.round(altitudeFt / 100),
      now,
    });
    computed.notes.push(...charts.notes);
    computed.weatherCharts = { formattedHtml: charts.formattedHtml, source: "computed" };
  } catch (error) {
    computed.needs.weather_charts = `charts for the route (${reasonOf(error)})`;
  }
}

/** Fuel section needs: none with compliance or nav log fuel; else what the nav log lacked. */
function fuelSection(input: Input, computed: ComputedSections): void {
  if (input.compliance || computed.navLog?.fuel) return;
  if (!computed.navLog) {
    computed.needs.fuel = "a navigation log (see that section)";
    return;
  }
  const flowAsk = computed.missing.find((item) => item.section === "fuel" && item.isRequired);
  if (flowAsk) computed.needs.fuel = flowAsk.ask;
  else
    requireData(
      computed,
      "fuel",
      "the cruise fuel flow in pounds per hour at its power setting (performance.cruise.fuelFlowPph)",
    );
}

/** Computes every wanted section the caller passed no output for. */
export async function computeSections(
  input: Input,
  wanted: readonly BriefingSection[],
  now: Date,
): Promise<ComputedSections> {
  const computed: ComputedSections = {
    navLog: null,
    weightBalance: null,
    weatherCharts: null,
    needs: {},
    missing: [],
    sectionNotes: {},
    notes: [],
  };
  const isWanted = (section: BriefingSection) => wanted.includes(section);
  const loading = resolveLoading(input);
  await Promise.all([
    isWanted("nav_log") || isWanted("fuel") || isWanted("weight_balance")
      ? navLogSection(input, loading, computed)
      : null,
    isWanted("weather_charts") ? chartsSection(input, computed, now) : null,
  ]);
  if (isWanted("weight_balance")) weightBalanceSection(input, loading, computed);
  if (isWanted("fuel")) fuelSection(input, computed);
  computed.missing = computed.missing.filter((item) => wanted.includes(item.section));
  return computed;
}
