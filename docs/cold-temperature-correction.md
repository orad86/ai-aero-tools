# Cold temperature correction

`calculate_cold_temperature_correction` raises published minimum altitudes for low aerodrome
temperature, by the method of ICAO PANS-OPS. This page records the source, the equation, each
step of the calculation, how it was checked against ICAO's own table, and its limits.

Planning aid, NOT FOR OPERATIONAL NAVIGATION. The pilot in command decides, and an operator's or
State's published procedure takes precedence.

## Why a correction is needed

A barometric altimeter is calibrated to the International Standard Atmosphere (ISA). In air colder
than ISA, the pressure levels are closer together, so the aircraft is lower than the altimeter shows.
PANS-OPS Vol I, Part II, 1.7.1: temperatures lower than standard "result in the actual altitude of an
aircraft being lower than that indicated by the barometric altimeter. As a consequence, the MOC
actually achieved could be lower than the prescribed MOC. In order to prevent this, the pilot shall
correct for low temperatures."

## Sources

| Document                                                                            | Paragraphs                        | Used for                                                                                       |
| ----------------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------- |
| ICAO Doc 8168, PANS-OPS, Vol III, Aircraft Operating Procedures (1st edition, 2018) | Section 2, Chapter 4, 4.1, 4.3    | Requirement, rule of thumb, Table 2-4-1, the equation, accuracy, lapse rate, small corrections |
| ICAO Doc 8168, PANS-OPS, Vol I, Flight Procedures (6th edition, 2018)               | Part II, Section 1, 1.7; 5.4.3.7  | Which altitudes to correct; baro-VNAV temperature limits                                       |
| ICAO Doc 8168, PANS-OPS, Vol II, Construction of Procedures (7th edition, 2020)     | Part III, Section 3, Ch. 4, App A | Background: the ESDU equation procedure designers use for the final approach angle             |

## The method in PANS-OPS

PANS-OPS Vol III, 4.3 gives three levels of precision:

1. **Rule of thumb (4.3.1).** "An approximate correction is 4 per cent height increase for every 10°C
   below standard temperature as measured at the altimeter setting source. This is safe for all
   altimeter setting source altitudes for temperatures above –15°C."
2. **Tables (4.3.2).** For colder temperatures, Tables 2-4-1 a) (metres) and b) (feet) give "values to
   be added by the pilot to minimum promulgated heights/altitudes". They are computed for a sea-level
   aerodrome, "therefore conservative when applied at higher aerodromes", and rounded up to the next
   5 m or 10 ft (Note 1).
3. **Equation (4.3.3).** The tables "were based on the following equation, which may be used ... to
   calculate temperature corrections for specific conditions". It is within 5 % of the accurate
   correction for altimeter setting sources up to 3 000 m (10 000 ft) and minimum heights up to
   1 500 m (5 000 ft) above that source.

The tool uses the equation (3). For a sea-level aerodrome it gives the table's values exactly; for an
elevated aerodrome it gives the specific correction the table would only bound from above.

PANS-OPS 4.3.4 also cites a more accurate equation (ESDU Item 770221, Equation 24) that needs an
iterative solution and gives smaller corrections. The tool does not use it: the 4.3.3 equation is the
one ICAO tabulates for pilots, and it errs on the safe side.

## The equation

```
Correction = H × (15 − t0) / (273 + t0 − 0.5 × L0 × (H + Hss))
```

| Term          | Meaning (PANS-OPS Vol III 4.3.3)                                                  | Tool input                          |
| ------------- | --------------------------------------------------------------------------------- | ----------------------------------- |
| `H`           | Minimum height above the altimeter setting source (normally the aerodrome)        | `altitudeFt − aerodromeElevationFt` |
| `t0`          | `t_aerodrome + L0 × h_aerodrome`: the aerodrome temperature adjusted to sea level | computed                            |
| `L0`          | Standard lapse rate, 0.0065 °C per m or 0.00198 °C per ft                         | constant, 0.00198 °C/ft             |
| `Hss`         | Elevation of the altimeter setting source                                         | `aerodromeElevationFt`              |
| `t_aerodrome` | Temperature at the aerodrome (or specified temperature reporting point)           | `aerodromeTemperatureC`             |
| `h_aerodrome` | Elevation of the aerodrome (or specified temperature reporting point)             | `aerodromeElevationFt`              |

The tool takes one elevation for both the altimeter setting source and the temperature reporting
point, because both are normally the aerodrome (4.3.3; Note 2 of 4.3.5).

`15 − t0` equals the ISA temperature at the aerodrome minus the reported temperature, that is the ISA
deviation with its sign reversed. The correction is therefore positive only when the aerodrome is
colder than ISA.

## Step by step

For each altitude given:

1. **Height above the source.** `H = altitudeFt − aerodromeElevationFt`. An altitude at or below the
   aerodrome is not corrected, and a note names it.
2. **Sea-level temperature.** `t0 = aerodromeTemperatureC + 0.00198 × aerodromeElevationFt`.
3. **Cold or not.** If `15 − t0 ≤ 0` (the aerodrome is at or warmer than ISA), the correction is 0.
   PANS-OPS corrects for cold only and never lowers a minimum altitude.
4. **Correction.** Apply the equation above.
5. **Rounding.** Round up to the next 10 ft (Table 2-4-1, Note 1). An exact multiple of 10 stays
   where it is.
6. **Corrected altitude.** `altitudeFt + correctionFt`.

The result also gives the ISA temperature at the aerodrome (`15 − 0.00198 × elevation`, 1 decimal) and
the ISA deviation, for the briefing.

## Worked example

Aerodrome elevation 2,000 ft, reported temperature −20 °C.

- ISA at 2,000 ft: 15 − 0.00198 × 2,000 = 11.0 °C, so ISA−31.
- `t0` = −20 + 0.00198 × 2,000 = −16.04 °C; `15 − t0` = 31.04.

| Altitude        | Published | `H`   | Denominator `273 + t0 − 0.5 × L0 × (H + Hss)` | Correction (exact) | Rounded up | Corrected |
| --------------- | --------- | ----- | --------------------------------------------- | ------------------ | ---------- | --------- |
| IF              | 5,000     | 3,000 | 256.96 − 4.95 = 252.01                        | 369.5              | 370        | 5,370     |
| FAF             | 3,500     | 1,500 | 256.96 − 3.47 = 253.50                        | 183.7              | 190        | 3,690     |
| MDA             | 2,460     | 460   | 256.96 − 2.44 = 254.52                        | 56.1               | 60         | 2,520     |
| Missed approach | 6,000     | 4,000 | 256.96 − 5.94 = 251.02                        | 494.6              | 500        | 6,500     |

For comparison, Table 2-4-1 b) at −20 °C and 1,500 ft gives 210 ft: larger, because the table assumes
a sea-level aerodrome.

## Validation

`tests/tools/flight-planning/calculate-cold-temperature-correction.test.ts`:

- **Table 2-4-1 b).** With a sea-level aerodrome, the equation reproduces all 84 cells of the feet
  table (temperatures 0 to −50 °C, heights 200 to 5,000 ft) exactly.
- **Rule of thumb.** For every temperature from −15 °C to ISA, every setting source elevation from 0
  to 10,000 ft and every height to 5,000 ft, the 4 % per 10 °C estimate is never smaller than the
  equation: ICAO's "safe ... for temperatures above –15°C" holds. At −30 °C it falls short, which is
  why PANS-OPS gives the table for colder temperatures.
- **Worked example** above, ISA and warmer (no correction), an altitude at the aerodrome, and the
  accuracy notes.

### A discrepancy in the metre table

Table 2-4-1 a) (metres), row −10 °C, prints 25 m at 180 m and 20 m at 210 m. The equation gives
17.1 m at 180 m (rounded up to the next 5 m: 20 m), and a correction cannot shrink as the height
grows, so the 25 is most likely a misprint. The tool works in feet and is unaffected; the feet table
has no such cell.

## When to apply it, and what to correct

The tool returns the corrections; these PANS-OPS rules are repeated in its notes.

- **Which altitudes.** All published minimum altitudes/heights, in conventional and PBN procedures:
  initial and intermediate segments, DA/H or MDA/H, and missed approach altitudes (Vol I, Part II,
  1.7.1). The altimeter stays on the QNH given; the altitudes are raised.
- **Small corrections.** "It is appropriate to apply a temperature correction when the value of the
  correction exceeds 20 per cent of the associated minimum obstacle clearance (MOC)" (Vol III 4.3.6).
- **Baro-VNAV.** The final approach path of an APV baro-VNAV procedure is protected by design down to
  the minimum temperature on the chart (effective path angle not below 2.5°). Below it, baro-VNAV is
  not permitted unless the FMS has approved automatic cold temperature compensation; LNAV may still be
  flown with the corrections applied to all minimum altitudes (Vol I, Part II, 5.4.3.7).
- **ATC.** Under vectoring the controller's minimum vectoring altitudes account for the cold. When
  ATC assigns an altitude the pilot finds unacceptable because of low temperature, the pilot should
  request a higher one; otherwise the clearance is taken as accepted (Vol III Chapter 4 Note, 4.1.4).
- **Temperature source.** Use the temperature at the altimeter setting source, normally the
  aerodrome; en route, the source nearest the aircraft (Vol III 4.3.2 Note 2, 4.3.5 Note 2).

## Limits

- **Lapse rate.** Both PANS-OPS equations assume the off-standard temperature changes with height at
  the standard rate. Real lapse rates vary (inversions are common in cold air); the linear
  approximation is a satisfactory estimate up to 4 000 m (12 000 ft) (4.3.5). A note flags heights
  more than 5,000 ft above the source and setting sources above 10,000 ft, outside the 5 % range of
  4.3.3.
- **Cold only.** No correction is computed for warm temperatures; ICAO raises altitudes, it does not
  lower them.
- **Not included.** Pressure correction for flight levels (30 ft per hPa below 1013 hPa, Vol III
  4.2.1), mountain wind corrections (4.5), and the final approach angle tables procedure designers use
  (Vol II App A). An operator's or State's own method (AIP GEN 3.3.5) comes first.
- **Not `calculate_e6b` `true_altitude`.** That mode estimates true altitude from the outside air
  temperature at altitude. This tool follows ICAO's method for minimum altitudes, from the
  temperature at the aerodrome.

## Example call

```ts
await handlers.calculate_cold_temperature_correction({
  aerodromeTemperatureC: -20, // METAR temperature
  aerodromeElevationFt: 2000,
  altitudes: [
    { label: "IF", altitudeFt: 5000 },
    { label: "FAF", altitudeFt: 3500 },
    { label: "MDA", altitudeFt: 2460 },
    { label: "Missed approach", altitudeFt: 6000 },
  ],
});
// isaDeviationC -31; corrections 370, 190, 60, 500 ft; corrected 5,370, 3,690, 2,520, 6,500 ft
```
