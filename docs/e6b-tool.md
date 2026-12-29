# calculate_e6b: E6B flight computer

`calculate_e6b` does the twelve calculations of an E6B flight computer. Pick one with `calculation` and pass its inputs. It is pure: no network calls. Gather OAT, QNH and winds with other tools first.

A missing input fails with the field name and an example, e.g. `density_altitude needs oatC. Example: oatC: 15`. Unknown fields are dropped. Every result has `calculation`, the computed values (camelCase, unit suffix) and a one-line `explanation`.

## Quick reference

| `calculation`            | Inputs                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `density_altitude`       | `pressureAltitudeFt`, `oatC`                                                                                                           |
| `pressure_altitude`      | `fieldElevationFt`, `qnhHpa` or `qnhInHg`                                                                                              |
| `true_airspeed`          | `casKt`, `pressureAltitudeFt`, `oatC`                                                                                                  |
| `calibrated_airspeed`    | `tasKt`, `pressureAltitudeFt`, `oatC`                                                                                                  |
| `mach_number`            | `tasKt`, `oatC`                                                                                                                        |
| `crosswind_component`    | `runwayHeadingDeg`, `windDirectionDeg`, `windSpeedKt`                                                                                  |
| `wind_correction`        | `trueCourseDeg`, `tasKt`, `windDirectionDeg`, `windSpeedKt`                                                                            |
| `fuel_endurance`         | two of `timeHr`, `distanceNm`, `groundSpeedKt`; optional `fuelFlowPerHr` and `fuelAvailable` in any one unit (gallons, litres, pounds) |
| `true_altitude`          | `indicatedAltitudeFt`, `oatC`, `qnhHpa` or `qnhInHg`                                                                                   |
| `off_course_correction`  | `distanceOffCourseNm`, `distanceFlownNm`, `distanceRemainingNm`                                                                        |
| `climb_descent_planning` | `altitudeChangeFt` (negative to descend) and two of `verticalRateFpm`, `distanceNm`, `groundSpeedKt`                                   |
| `temperature_conversion` | `temperatureC` or `temperatureF`                                                                                                       |

## Calculations

### 1. Density altitude (`density_altitude`)

**Inputs:** `pressureAltitudeFt`, `oatC`.

**Method:** DA ≈ PA + 120 ft per °C above ISA, with ISA = 15 − 1.98 °C per 1000 ft (FAA-H-8083-25C ch. 11 rule of thumb).

```json
// input
{"calculation":"density_altitude","pressureAltitudeFt":5000,"oatC":30}
// data
{
  "calculation": "density_altitude",
  "densityAltitudeFt": 7988,
  "pressureAltitudeFt": 5000,
  "isaTemperatureC": 5.1,
  "isaDeviationC": 24.9,
  "explanation": "At PA 5000 ft with OAT 30°C (ISA+24.9°C), density altitude is 7988 ft."
}
```

### 2. Pressure altitude (`pressure_altitude`)

**Inputs:** `fieldElevationFt`, `qnhHpa` or `qnhInHg`.

**Method:** PA = elevation + 30 ft per hPa below 1013.25 (the usual rule of thumb; 1 inHg ≈ 1000 ft).

```json
// input
{"calculation":"pressure_altitude","fieldElevationFt":1000,"qnhInHg":29.42}
// data
{
  "calculation": "pressure_altitude",
  "pressureAltitudeFt": 1509,
  "fieldElevationFt": 1000,
  "qnhHpa": 996.28,
  "explanation": "Field elevation 1000 ft with QNH 996.28 hPa gives pressure altitude 1509 ft."
}
```

### 3. True airspeed (`true_airspeed`)

**Inputs:** `casKt`, `pressureAltitudeFt`, `oatC`.

**Method:** the subsonic compressible equations, so it holds at jet speeds too. Impact pressure from CAS at sea level: qc/P0 = (1 + 0.2 × (CAS / a0)²)^3.5 − 1, with a0 = 661.5 kt. Mach from qc over the ISA static pressure P at the pressure altitude: M = √(5 × ((qc/P + 1)^(1/3.5) − 1)). TAS = M × speed of sound at `oatC`, the static air temperature. Also returns Mach. An airspeed above Mach 1 returns an error.

A flight computer without a compressibility correction (TAS = CAS / √σ) reads higher: 475 kt instead of 452 kt for 280 kt CAS at FL310 and -38 °C.

```json
// input
{"calculation":"true_airspeed","casKt":150,"pressureAltitudeFt":8000,"oatC":-1}
// data
{
  "calculation": "true_airspeed",
  "tasKt": 169,
  "casKt": 150,
  "mach": 0.263,
  "pressureAltitudeFt": 8000,
  "oatC": -1,
  "explanation": "CAS 150 kt at PA 8000 ft and OAT -1°C gives TAS 169 kt (Mach 0.263)."
}
```

### 4. Calibrated airspeed (`calibrated_airspeed`)

**Inputs:** `tasKt`, `pressureAltitudeFt`, `oatC`.

**Method:** The inverse of true_airspeed, also subsonic only.

```json
// input
{"calculation":"calibrated_airspeed","tasKt":170,"pressureAltitudeFt":8000,"oatC":-1}
// data
{
  "calculation": "calibrated_airspeed",
  "casKt": 151,
  "tasKt": 170,
  "pressureAltitudeFt": 8000,
  "oatC": -1,
  "explanation": "TAS 170 kt at PA 8000 ft and OAT -1°C gives CAS 151 kt."
}
```

### 5. Mach number (`mach_number`)

**Inputs:** `tasKt`, `oatC`.

**Method:** Speed of sound = 38.967 × √(OAT + 273.15) kt.

```json
// input
{"calculation":"mach_number","tasKt":250,"oatC":-30}
// data
{
  "calculation": "mach_number",
  "mach": 0.411,
  "tasKt": 250,
  "speedOfSoundKt": 608,
  "oatC": -30,
  "explanation": "TAS 250 kt at OAT -30°C is Mach 0.411 (speed of sound 608 kt)."
}
```

### 6. Crosswind component (`crosswind_component`)

**Inputs:** `runwayHeadingDeg`, `windDirectionDeg`, `windSpeedKt`.

**Method:** Headwind = W × cos θ, crosswind = W × sin θ, θ = wind − runway. Positive crosswind is from the right.

```json
// input
{"calculation":"crosswind_component","runwayHeadingDeg":270,"windDirectionDeg":310,"windSpeedKt":15}
// data
{
  "calculation": "crosswind_component",
  "headwindKt": 11.5,
  "crosswindKt": 9.6,
  "runwayHeadingDeg": 270,
  "windDirectionDeg": 310,
  "windSpeedKt": 15,
  "explanation": "RWY 27, wind 310°/15 kt: 11.5 kt headwind, 9.6 kt crosswind from the right."
}
```

### 7. Wind correction (wind triangle) (`wind_correction`)

**Inputs:** `trueCourseDeg`, `tasKt`, `windDirectionDeg`, `windSpeedKt`.

**Method:** WCA = asin(XW / TAS), GS = √(TAS² − XW²) − HW (FAA-H-8083-25C ch. 16). Fails when the crosswind is not less than TAS (no heading holds the course) or the ground speed would not be positive.

```json
// input
{"calculation":"wind_correction","trueCourseDeg":90,"tasKt":120,"windDirectionDeg":360,"windSpeedKt":20}
// data
{
  "calculation": "wind_correction",
  "windCorrectionAngleDeg": -10,
  "groundSpeedKt": 118,
  "trueHeadingDeg": 80,
  "trueCourseDeg": 90,
  "tasKt": 120,
  "windDirectionDeg": 360,
  "windSpeedKt": 20,
  "explanation": "TC 90°, TAS 120 kt, wind 360°/20 kt: WCA -10°, TH 80°, GS 118 kt."
}
```

### 8. Time, speed, distance and fuel (`fuel_endurance`)

**Inputs:** two of `timeHr`, `distanceNm`, `groundSpeedKt`; optional `fuelFlowPerHr` and `fuelAvailable` in any one unit (gallons, litres, pounds).

**Method:** Solves the missing one of time = distance / speed; with a fuel flow, fuel used; with fuel available, endurance and range.

```json
// input
{"calculation":"fuel_endurance","distanceNm":150,"groundSpeedKt":120,"fuelFlowPerHr":10,"fuelAvailable":40}
// data
{
  "calculation": "fuel_endurance",
  "timeHr": 1.25,
  "timeMin": 75,
  "distanceNm": 150,
  "groundSpeedKt": 120,
  "fuelUsed": 12.5,
  "enduranceHr": 4,
  "enduranceMin": 240,
  "rangeNm": 480,
  "explanation": "GS 120 kt, 150 NM in 75 min; fuel used 12.5; endurance 240 min; range 480 NM."
}
```

### 9. True altitude (`true_altitude`)

**Inputs:** `indicatedAltitudeFt`, `oatC`, `qnhHpa` or `qnhInHg`.

**Method:** TA ≈ IA × T / T_ISA (kelvin). An approximation that treats the whole indicated altitude as height above the altimeter station, so it overstates the correction for high stations.

```json
// input
{"calculation":"true_altitude","indicatedAltitudeFt":9000,"oatC":-15,"qnhHpa":1013.25}
// data
{
  "calculation": "true_altitude",
  "trueAltitudeFt": 8594,
  "indicatedAltitudeFt": 9000,
  "oatC": -15,
  "qnhHpa": 1013.25,
  "explanation": "Indicated 9000 ft with OAT -15°C and QNH 1013.25 hPa gives true altitude 8594 ft."
}
```

### 10. Off-course correction (1-in-60) (`off_course_correction`)

**Inputs:** `distanceOffCourseNm`, `distanceFlownNm`, `distanceRemainingNm`.

**Method:** Track error = 60 × off / flown; correction to destination = 60 × off / remaining; total = both.

```json
// input
{"calculation":"off_course_correction","distanceOffCourseNm":2,"distanceFlownNm":60,"distanceRemainingNm":40}
// data
{
  "calculation": "off_course_correction",
  "trackErrorDeg": 2,
  "correctionToDestinationDeg": 3,
  "totalCorrectionDeg": 5,
  "distanceOffCourseNm": 2,
  "distanceFlownNm": 60,
  "distanceRemainingNm": 40,
  "explanation": "2 NM off course after 60 NM: track error 2°, correction to destination 3°, total correction 5° (1-in-60 rule)."
}
```

### 11. Climb and descent planning (`climb_descent_planning`)

**Inputs:** `altitudeChangeFt` (negative to descend) and two of `verticalRateFpm`, `distanceNm`, `groundSpeedKt`.

**Method:** Time = altitude change / rate; distance = ground speed × time; also the gradient in degrees and ft/NM.

```json
// input
{"calculation":"climb_descent_planning","altitudeChangeFt":-3000,"verticalRateFpm":500,"groundSpeedKt":120}
// data
{
  "calculation": "climb_descent_planning",
  "direction": "descent",
  "altitudeChangeFt": 3000,
  "verticalRateFpm": 500,
  "timeMin": 6,
  "distanceNm": 12,
  "gradientDeg": 2.4,
  "gradientFtPerNm": 250,
  "explanation": "3000 ft descent: 500 fpm over 12 NM in 6 min (gradient 2.4°, 250 ft/NM)."
}
```

### 12. Temperature conversion (`temperature_conversion`)

**Inputs:** `temperatureC` or `temperatureF`.

**Method:** °F = °C × 9/5 + 32.

```json
// input
{"calculation":"temperature_conversion","temperatureC":-40}
// data
{
  "calculation": "temperature_conversion",
  "celsius": -40,
  "fahrenheit": -40,
  "explanation": "-40°C = -40°F"
}
```

## Notes

- **QNH:** give `qnhHpa` or `qnhInHg`; when both are given, `qnhHpa` wins.
- **Wind direction** is the direction the wind blows FROM, in degrees true, as in METAR and TAF.
- **Fuel units:** `fuel_endurance` works in whatever unit you use for both `fuelFlowPerHr` and `fuelAvailable`.
- **Rounding:** altitudes to whole feet, speeds to whole knots, Mach to 3 decimals, angles to whole degrees, wind components to 0.1 kt.
- Planning aid, NOT FOR OPERATIONAL NAVIGATION.
