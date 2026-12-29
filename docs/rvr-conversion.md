# RVR conversion

`calculate_rvr_conversion` converts between a reported meteorological visibility and RVR, by the
method of ICAO Doc 9365. This page records the source, the definitions, each step of the
calculation, the conditions under which a conversion may not be used, and how it is tested.

Planning aid, NOT FOR OPERATIONAL USE without the operator's procedures. The pilot in command
decides, and an operator's or State's published minima and conversion rules take precedence.

## Why a conversion exists

Runway visual range (RVR) and meteorological visibility are measured differently. RVR is how far a
pilot on the runway centre line can see the runway lights or markings; it depends on the lights'
intensity and the background luminance. Meteorological visibility is how far a black object can be seen against a bright background (by
day), or lights of about 1 000 candelas (by night) (ICAO Annex 3 definitions). Approach minima are mostly expressed as
RVR, so when no RVR is reported, the reported visibility is converted to an equivalent value.

Doc 9365, Appendix E, 3: "Because runway visual range and meteorological visibility are established
differently, a ratio can be established between the two. The effect of lighting intensities and
background luminance plays a role when establishing a runway visual range."

## Sources

| Document                                                            | Paragraphs                 | Used for                                     |
| ------------------------------------------------------------------- | -------------------------- | -------------------------------------------- |
| ICAO Doc 9365, Manual of All-Weather Operations (3rd edition, 2013) | Definitions                | Converted meteorological visibility (CMV)    |
| ICAO Doc 9365 (3rd edition, 2013)                                   | Appendix E, 1–5, Table E-1 | Conversion factors and the conditions of use |

Appendix E traces the method to JAR-OPS 1 (1995) and EU-OPS (2008), where the term CMV was introduced
for converted values above 2 000 m once straight-in RVR minima reached 5 000 m (App E, 1–2).

## Definition

**Converted meteorological visibility (CMV):** "A value (equivalent to an RVR) which is derived from
the reported meteorological visibility" (Doc 9365, Definitions). The tool returns a CMV, never a
measured RVR.

## Table E-1

"RVR/CMV = reported meteorological visibility multiplied by":

| Lighting elements in operation                     | Day | Night          | Tool `lighting`  |
| -------------------------------------------------- | --- | -------------- | ---------------- |
| High intensity approach and runway lighting        | 1.5 | 2.0            | `high_intensity` |
| Any type of lighting installation other than above | 1.0 | 1.5            | `other`          |
| No lighting                                        | 1.0 | Not applicable | `none`           |

The factor is larger at night and with brighter lights because runway lights are seen further than
the unlit objects meteorological visibility is judged by.

## Conditions of use (Appendix E, 4 and 5)

"An operator must ensure that a meteorological visibility to RVR/CMV conversion is not used for
take-off, for calculating any other required RVR minimum less than 800 m (1/2 statute mile) or when
reported RVR is available." In all other cases Table E-1 is to be used (5).

Note to paragraph 5: an RVR reported as above the maximum value the aerodrome operator assesses, such
as "RVR more than 1 500 metres", is not a reported value for this purpose.

How the tool applies them:

| Condition                   | The tool can see it?              | What it does                                                      |
| --------------------------- | --------------------------------- | ----------------------------------------------------------------- |
| Required RVR below 800 m    | Yes, from `requiredRvrM`          | `isConversionPermitted: false`, a reason, no `minimumVisibilityM` |
| No lighting at night        | Yes, from `lighting` and `period` | `factor: null`, `isConversionPermitted: false`, a reason          |
| Take-off                    | No                                | Listed in `conditions` on every result                            |
| RVR reported for the runway | No                                | Listed in `conditions`, with the "RVR more than" note             |

A CMV below 800 m gets a note: it could only be compared with a minimum below 800 m, for which a
conversion is not permitted.

## Step by step

1. **Factor.** Look up Table E-1 by `lighting` and `period`. No lighting at night has none: the
   conversion is not applicable.
2. **Permission.** Not permitted when there is no factor or `requiredRvrM` is below 800 m.
3. **Visibility to CMV** (when `visibilityM` is given): `cmvM = visibilityM × factor`, to the metre.
4. **RVR minimum to visibility** (when `requiredRvrM` is given and the conversion is permitted):
   `minimumVisibilityM = requiredRvrM ÷ factor`, rounded **up** to the metre, so that the visibility
   always converts to at least the minimum.
5. **Check** (when both are given and the conversion is permitted): `meetsMinimum = cmvM ≥ requiredRvrM`.

## Worked examples

| Case                                               | Factor | Result                                          |
| -------------------------------------------------- | ------ | ----------------------------------------------- |
| Visibility 1 000 m, high intensity lighting, night | 2.0    | CMV 2 000 m                                     |
| Visibility 1 000 m, high intensity lighting, day   | 1.5    | CMV 1 500 m                                     |
| RVR minimum 1 500 m, high intensity, night         | 2.0    | Needs at least 750 m visibility                 |
| RVR minimum 1 000 m, other lighting, night         | 1.5    | 666.7 → needs at least 667 m                    |
| Visibility 1 000 m against RVR 1 500 m, HI, night  | 2.0    | CMV 2 000 m ≥ 1 500 m: meets the minimum        |
| Visibility 700 m against RVR 1 200 m, HI, day      | 1.5    | CMV 1 050 m < 1 200 m: does not meet it         |
| RVR minimum 750 m, any lighting                    | —      | Not permitted: below 800 m, reported RVR needed |
| Any visibility, no lighting, night                 | —      | Not applicable                                  |

## Day and night

Doc 9365 does not define day and night for Table E-1. ICAO Annexes 2 and 6 define night as the hours
between the end of evening civil twilight and the beginning of morning civil twilight, or such other
period as the appropriate authority prescribes. `get_sunrise_sunset` returns the civil twilight times
for an aerodrome.

## Validation

`tests/tools/weather/calculate-rvr-conversion.test.ts`:

- Every cell of Table E-1, including "not applicable".
- RVR minimum to visibility for each factor, with rounding up (1 000 m ÷ 1.5 → 667 m).
- The 800 m limit on both sides (750 m refused, 800 m permitted) and with both inputs given.
- Meets and does not meet a minimum; the CMV-below-800 m note; the conditions always listed.
- Validation errors: neither input, an unknown lighting value.

## Limits

- **Metres only.** ICAO reports visibility and RVR in metres; a METAR in statute miles must be
  converted first (1 SM = 1 609.344 m).
- **Lighting is the caller's.** The tool cannot tell which lights are in operation; NOTAMs and the
  AIP say.
- **Not an approach ban.** The tool gives the equivalent value. Whether an approach may continue
  depends on the operator's minima and the State's approach-ban rules.
- **Other conversions.** National tables (for example 14 CFR 91.175(h), which converts US RVR in feet
  to ground visibility in statute miles) are separate methods and are not used here.

## Example call

```ts
await handlers.calculate_rvr_conversion({
  visibilityM: 1000, // METAR visibility
  requiredRvrM: 1500, // approach chart RVR minimum
  lighting: "high_intensity",
  period: "night",
});
// factor 2.0, cmvM 2000, minimumVisibilityM 750, meetsMinimum true
```
