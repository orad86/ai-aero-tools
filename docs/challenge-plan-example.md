# A real `challenge-plan` run

The first round of the [`aero-tools` skill](../skills/aero-tools/SKILL.md)'s "Challenge the plan" recipe, unedited. It is a record of 30 December 2026, not a briefing: don't use it for a flight.

- **Client and model:** Claude Code 2.1.358 with Claude Opus 5.6 and no tools but this server's. The run took 3 min 42 s.
- **NOTAMs:** real ones, fetched from SkyLink through a hosted copy of the server minutes before and replayed to the local one.
- **Not a real flight:** the plan was made up for the example.

## The request

```text
/aero:challenge-plan LGAV to LGTS today at 1200Z, Cessna 172S, IFR at FL080, alternate LGKV. Cruise 115 kt and 54 lb/h, climb 80 kt at 500 ft/min. Two in front, 340 lb, and 50 gal of fuel. 5% contingency, 45 min reserve.
```

The run was not interactive, so the message this command sends was passed to Claude Code directly.

## The 33 tool calls

- `get_airport` × 3
- `get_metar_taf` × 3
- `find_enroute_route` × 2
- `calculate_weight_balance`
- `detect_weather_hazards` × 2
- `get_winds_aloft`
- `get_sunrise_sunset` × 2
- `get_notams` × 6
- `detect_overwater_segments`
- `calculate_minimum_safe_altitude` × 3
- `check_plan_assumptions`
- `get_weather_forecast`
- `generate_nav_log`
- `find_nearby_airports`
- `calculate_glide_range` × 2
- `get_briefing_changes` × 2
- `check_flight_compliance`

## The answer

**Round 1. Data as of 11:07Z, 53 minutes before departure. The most urgent issue is the slot and flight plan, not the weather.**

**What the tools show**

- **Weather:** CAVOK at LGAV and LGTS, 10 km or more with few clouds at LGKV, and light winds. No ceiling, SIGMETs or hazards are forecast for your times.
- **Times:** you gave no route, so I used LGAV DCT SIGFO B1 SKP L617 AMSIV DCT LGTS, 162 NM. LGTS is at 13:29Z and LGKV, if needed, at 14:11Z. LGKV sunset is 15:02Z.
- **Fuel:** 172 lb is needed before taxi and 300 lb is on board, so 128 lb is spare. I assumed 70 lb/h in the climb, and 115 kt, 500 ft/min and 54 lb/h in the descent.
- **Weight and CG:** 2,303 lb, within limits, but using a typical empty weight.

❓ **Q1 - Slot, flight plan and latest takeoff**: NOTAM A3881/26 requires an airport slot at LGAV for all flights, including general aviation. A3561/26 has your handler setting the off-block and start-up times. Do you have the slot and handler confirmed, and is the plan filed and accepted?

➡️ If any of the three is missing, move the departure now. IFR plans normally need at least 60 minutes' notice (general knowledge; check the Greek AIP). Set 12:45Z as the latest takeoff, which still reaches LGKV before sunset.

---

❓ **Q2 - Runway and approach at LGTS**: runway 10/28 is closed until 14:00Z (A4762/26), after your ETA. That leaves 16/34. The FSK VOR/DME, THS NDB, FIS locator and MIK TACAN are also out of service. Which approach will you fly, and can your aircraft fly it?

➡️ Brief one approach to 16 or 34 that uses none of those aids, and check it on the current chart. If 16/34 also closes before 14:00Z, go to LGKV.

---

❓ **Q3 - Engine failure over water**: about 95 NM of the route is over water, up to 17 NM from land. Glide range from 8,000 ft is about 11.8 NM (9:1 assumed, no wind). What survival equipment is on board?

➡️ Wear life jackets from engine start, and carry a raft and a PLB or ELT. Without a raft, take a route that stays within 11 NM of land. FL100 only gives 14.8 NM.

---

❓ **Q4 - Route and FL080**: what route did you file, and what are its minimum levels? Terrain plus 2,000 ft gives 7,700 ft near Evia and 8,300 ft within 35 NM of AGISA. My airway data has no minimum levels and is 9 cycles old.

➡️ Check B1 and L617 on a current chart. If either minimum is above FL080, file FL100.

---

❓ **Q5 - You**: is your instrument rating valid, and when did you last fly IFR, this type, and into LGTS? How long did you sleep?

➡️ My suggested limits: an IFR flight and a C172 flight in the last 30 days, and at least 7 hours' sleep. If you miss either, take an instructor or postpone.

---

❓ **Q6 - Your limits**: I checked with provisional ones: 1,000 ft ceiling, 5 km visibility, 15 kt crosswind and 5 kt tailwind. All hold on the current TAFs. Do you accept them, along with these triggers?

➡️ Accept them, and add:

- **Cancel or divert** if a new report goes below any limit.
- **Leave LGTS for LGKV** at 85 lb remaining (about 14 gal), which covers the alternate leg plus 45 minutes.
- **Turn back** for rough running or an electrical fault before the coast at about 51 NM. Land on 03R/21L, as 03L/21R is takeoff only (A4614/26).

**Four more questions are waiting:**

- LGKV as alternate: one model shows 0.8 SM visibility there, against 10 km or more in the METAR and TAF. There is also work in the runway strip.
- Actual empty weight, climb fuel and taxi fuel
- Parking and handling at LGTS
- Time pressure, and who is waiting for you

**Not checked:** approach charts, airway minimum levels, ATC flow delays and the SIGWX chart. I saw some FIR-wide NOTAMs only in shortened form, including a restricted area south of LGAV up to 3,000 ft (A4478/26, 06:00–15:00Z). Read those in the official briefing.

Answer by number; "as you recommend" is enough where it fits. **Start with Q1, because a new time reopens the rest.**
