// The individual regulatory checks. Each returns one ComplianceCheck.

import type { CheckFlightComplianceInput } from "./schema";

export interface ComplianceCheck {
  regulation: string;
  description: string;
  status: "pass" | "fail" | "warning" | "not_applicable";
  details: string;
  requiredValue?: string;
  actualValue?: string;
}

/** 14 CFR 91.169(b): the "1-2-3" exception, ceiling ≥ 2000 ft and visibility ≥ 3 SM. */
const NO_ALTERNATE_CEILING_FT = 2000;
const NO_ALTERNATE_VISIBILITY_SM = 3;
/** 14 CFR 91.169(c)(1)(i): standard alternate minimums, precision / non-precision approach. */
const PRECISION_ALTERNATE_CEILING_FT = 600;
const NON_PRECISION_ALTERNATE_CEILING_FT = 800;
const ALTERNATE_VISIBILITY_SM = 2;

const show = (value: number | undefined) => (value === undefined ? "unknown" : String(value));

/** Why 91.169 requires an alternate, or null when the 1-2-3 exception applies. */
export function alternateRequiredReason(input: CheckFlightComplianceInput): string | null {
  if (input.flightRules !== "IFR") return null;
  const { ceilingFt, visibilitySm, hasInstrumentApproach } = input.destinationForecast;
  if (!hasInstrumentApproach) return "the destination has no standard instrument approach";
  const reasons: string[] = [];
  if (ceilingFt === undefined || ceilingFt < NO_ALTERNATE_CEILING_FT)
    reasons.push(`ceiling ${show(ceilingFt)} ft, below ${String(NO_ALTERNATE_CEILING_FT)} ft`);
  if (visibilitySm === undefined || visibilitySm < NO_ALTERNATE_VISIBILITY_SM)
    reasons.push(
      `visibility ${show(visibilitySm)} SM, below ${String(NO_ALTERNATE_VISIBILITY_SM)} SM`,
    );
  return reasons.length > 0 ? `1-2-3 rule not met: ${reasons.join(", ")}` : null;
}

/** The alternate rule cited for each operation; 121.619(a) repeats the 1-2-3 rule, 135.223(b) is stricter. */
const ALTERNATE_RULE = {
  part91: "91.169(a)-(b)",
  part121: "121.619(a)",
  part135: "135.223",
} as const;

/** 135.223(b): the 1-2-3 rule is not enough; the ceiling must clear the approach minimums by 1500 ft. */
const PART_135_NOTE =
  "135.223(b) also needs a ceiling 1500 ft above the lowest circling MDA (or above the lowest published " +
  "minimum, at least 2000 ft above the airport) and visibility of 3 SM or the minimum + 2 SM: check the approach charts.";

/** Status and wording of the alternate check on an IFR flight. */
function alternateVerdict(
  input: CheckFlightComplianceInput,
  reason: string | null,
): Pick<ComplianceCheck, "status" | "details"> {
  const filed = input.alternateIcao;
  if (reason && filed)
    return { status: "pass", details: `Alternate required (${reason}); filed: ${filed}.` };
  if (reason) return { status: "fail", details: `Alternate required (${reason}) but none filed.` };
  if (input.operationType === "part135")
    return { status: "warning", details: `1-2-3 rule met. ${PART_135_NOTE}` };
  return { status: "pass", details: "Alternate not required: the 1-2-3 rule is met." };
}

export function alternateCheck(
  input: CheckFlightComplianceInput,
  reason: string | null,
): ComplianceCheck {
  if (input.flightRules !== "IFR")
    return {
      regulation: "91.169",
      description: "IFR alternate",
      status: "not_applicable",
      details: "VFR flight: the IFR alternate rule does not apply.",
    };
  return {
    regulation: ALTERNATE_RULE[input.operationType],
    description: "IFR alternate (1-2-3 rule)",
    ...alternateVerdict(input, reason),
    requiredValue: reason ? "An alternate airport" : "None",
    actualValue: input.alternateIcao ?? "None",
  };
}

/** 91.169(c) standard minimums; an alternate with published alternate minimums uses those instead. */
type AlternateForecast = NonNullable<CheckFlightComplianceInput["alternateForecast"]>;

/** How the alternate forecast compares with the standard minimums. */
function alternateWeatherVerdict(forecast: AlternateForecast, minimumCeilingFt: number) {
  const isKnown = forecast.ceilingFt !== undefined && forecast.visibilitySm !== undefined;
  const meets =
    (forecast.ceilingFt ?? Infinity) >= minimumCeilingFt &&
    (forecast.visibilitySm ?? Infinity) >= ALTERNATE_VISIBILITY_SM;
  if (!meets)
    return { status: "warning" as const, summary: "is below the standard alternate minimums." };
  if (!isKnown)
    return { status: "warning" as const, summary: "is incomplete: confirm it meets the minimums." };
  return { status: "pass" as const, summary: "meets the standard alternate minimums." };
}

export function alternateWeatherCheck(input: CheckFlightComplianceInput): ComplianceCheck | null {
  const forecast = input.alternateForecast;
  if (input.flightRules !== "IFR" || !input.alternateIcao || !forecast) return null;
  const minimumCeilingFt = forecast.hasPrecisionApproach
    ? PRECISION_ALTERNATE_CEILING_FT
    : NON_PRECISION_ALTERNATE_CEILING_FT;
  const verdict = alternateWeatherVerdict(forecast, minimumCeilingFt);
  return {
    regulation: "91.169(c)",
    description: "Alternate weather minimums",
    status: verdict.status,
    details: `${input.alternateIcao} forecast ${verdict.summary}`,
    requiredValue: `${String(minimumCeilingFt)} ft / ${String(ALTERNATE_VISIBILITY_SM)} SM (unless the alternate publishes its own)`,
    actualValue: `${show(forecast.ceilingFt)} ft / ${show(forecast.visibilitySm)} SM`,
  };
}
