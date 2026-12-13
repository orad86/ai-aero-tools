// Aircraft type profiles carried over from the original ai-aero-tools: weight-and-balance profiles
// (stations, arms, CG envelope, limits, typical empty weight) and typical cruise fuel flows. These are
// TYPICAL values, not verified against the manufacturer's POH/AFM or a type-certificate data sheet:
// every result built from them says so. Where a verified profile exists for the same type
// (src/tools/aircraft/calculate-weight-balance/profiles.ts), the verified one is used instead.
// Generated from the original weight-balance-tool.ts profiles; edit by hand only to correct a value
// against a cited document (then move that profile to the verified set).

import type { AircraftProfile } from "../tools/aircraft/calculate-weight-balance/schema";

/** Weight-and-balance profiles by ICAO type designator (typical values). */
export const TYPICAL_WB_PROFILES: Record<string, AircraftProfile> = {
  C172: {
    name: "Cessna 172S Skyhawk SP",
    maxRampWeightLbs: 2558,
    maxTakeoffWeightLbs: 2550,
    maxLandingWeightLbs: 2550,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 37,
        maxWeightLbs: 400,
      },
      {
        id: "copilot",
        name: "Front Passenger",
        armIn: 37,
        maxWeightLbs: 400,
      },
      {
        id: "rearLeft",
        name: "Rear Left Passenger",
        armIn: 73,
        maxWeightLbs: 200,
      },
      {
        id: "rearRight",
        name: "Rear Right Passenger",
        armIn: 73,
        maxWeightLbs: 200,
      },
      {
        id: "baggage1",
        name: "Baggage Area 1",
        armIn: 95,
        maxWeightLbs: 120,
      },
      {
        id: "baggage2",
        name: "Baggage Area 2",
        armIn: 123,
        maxWeightLbs: 50,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 48,
    usableFuelGal: 56,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 1500,
        forwardLimitIn: 35,
        aftLimitIn: 47.3,
      },
      {
        weightLbs: 1950,
        forwardLimitIn: 35,
        aftLimitIn: 47.3,
      },
      {
        weightLbs: 2550,
        forwardLimitIn: 40.5,
        aftLimitIn: 47.3,
      },
    ],
    typicalEmpty: {
      weightLbs: 1663,
      armIn: 40.5,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical C172S values. Verify with your specific aircraft POH and weight & balance report.); not verified against an official document.",
  },
  C182: {
    name: "Cessna 182T Skylane",
    maxRampWeightLbs: 3110,
    maxTakeoffWeightLbs: 3100,
    maxLandingWeightLbs: 2950,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 37,
        maxWeightLbs: 400,
      },
      {
        id: "copilot",
        name: "Front Passenger",
        armIn: 37,
        maxWeightLbs: 400,
      },
      {
        id: "rearLeft",
        name: "Rear Left Passenger",
        armIn: 74,
        maxWeightLbs: 200,
      },
      {
        id: "rearRight",
        name: "Rear Right Passenger",
        armIn: 74,
        maxWeightLbs: 200,
      },
      {
        id: "baggage1",
        name: "Baggage Area 1",
        armIn: 96,
        maxWeightLbs: 200,
      },
      {
        id: "baggage2",
        name: "Baggage Area 2",
        armIn: 123,
        maxWeightLbs: 50,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 46,
    usableFuelGal: 92,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 1800,
        forwardLimitIn: 35,
        aftLimitIn: 47,
      },
      {
        weightLbs: 2350,
        forwardLimitIn: 35,
        aftLimitIn: 47,
      },
      {
        weightLbs: 3100,
        forwardLimitIn: 41,
        aftLimitIn: 47,
      },
    ],
    typicalEmpty: {
      weightLbs: 1970,
      armIn: 41,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical C182T values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  PA28: {
    name: "Piper PA-28-181 Archer",
    maxRampWeightLbs: 2558,
    maxTakeoffWeightLbs: 2550,
    maxLandingWeightLbs: 2550,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 80.5,
        maxWeightLbs: 400,
      },
      {
        id: "copilot",
        name: "Front Passenger",
        armIn: 80.5,
        maxWeightLbs: 400,
      },
      {
        id: "rearLeft",
        name: "Rear Left Passenger",
        armIn: 118.1,
        maxWeightLbs: 200,
      },
      {
        id: "rearRight",
        name: "Rear Right Passenger",
        armIn: 118.1,
        maxWeightLbs: 200,
      },
      {
        id: "baggage",
        name: "Baggage",
        armIn: 142.8,
        maxWeightLbs: 200,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 95,
    usableFuelGal: 50,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 1400,
        forwardLimitIn: 82,
        aftLimitIn: 93,
      },
      {
        weightLbs: 1950,
        forwardLimitIn: 82,
        aftLimitIn: 93,
      },
      {
        weightLbs: 2550,
        forwardLimitIn: 87,
        aftLimitIn: 93,
      },
    ],
    typicalEmpty: {
      weightLbs: 1520,
      armIn: 86.4,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical PA-28-181 values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  C152: {
    name: "Cessna 152",
    maxRampWeightLbs: 1675,
    maxTakeoffWeightLbs: 1670,
    maxLandingWeightLbs: 1670,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 39,
        maxWeightLbs: 250,
      },
      {
        id: "copilot",
        name: "Front Passenger",
        armIn: 39,
        maxWeightLbs: 250,
      },
      {
        id: "baggage",
        name: "Baggage",
        armIn: 64,
        maxWeightLbs: 120,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 42,
    usableFuelGal: 26,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 1100,
        forwardLimitIn: 31,
        aftLimitIn: 36.5,
      },
      {
        weightLbs: 1350,
        forwardLimitIn: 31,
        aftLimitIn: 36.5,
      },
      {
        weightLbs: 1670,
        forwardLimitIn: 33,
        aftLimitIn: 36.5,
      },
    ],
    typicalEmpty: {
      weightLbs: 1104,
      armIn: 31.5,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical C152 values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  DA40: {
    name: "Diamond DA40 Diamond Star",
    maxRampWeightLbs: 2546,
    maxTakeoffWeightLbs: 2535,
    maxLandingWeightLbs: 2535,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 94,
        maxWeightLbs: 242,
      },
      {
        id: "copilot",
        name: "Front Passenger",
        armIn: 94,
        maxWeightLbs: 242,
      },
      {
        id: "rearLeft",
        name: "Rear Left Passenger",
        armIn: 128,
        maxWeightLbs: 200,
      },
      {
        id: "rearRight",
        name: "Rear Right Passenger",
        armIn: 128,
        maxWeightLbs: 200,
      },
      {
        id: "baggage",
        name: "Baggage",
        armIn: 153,
        maxWeightLbs: 66,
      },
      {
        id: "baggageExt",
        name: "Extended Baggage",
        armIn: 175,
        maxWeightLbs: 44,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 98,
    usableFuelGal: 50,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 1650,
        forwardLimitIn: 90,
        aftLimitIn: 99,
      },
      {
        weightLbs: 2100,
        forwardLimitIn: 90,
        aftLimitIn: 99,
      },
      {
        weightLbs: 2535,
        forwardLimitIn: 93,
        aftLimitIn: 99,
      },
    ],
    typicalEmpty: {
      weightLbs: 1755,
      armIn: 95,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical DA40 values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  DA42: {
    name: "Diamond DA42 Twin Star",
    maxRampWeightLbs: 3968,
    maxTakeoffWeightLbs: 3935,
    maxLandingWeightLbs: 3748,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 94,
        maxWeightLbs: 242,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 94,
        maxWeightLbs: 242,
      },
      {
        id: "rearLeft",
        name: "Rear Left Passenger",
        armIn: 130,
        maxWeightLbs: 200,
      },
      {
        id: "rearRight",
        name: "Rear Right Passenger",
        armIn: 130,
        maxWeightLbs: 200,
      },
      {
        id: "noseBaggage",
        name: "Nose Baggage",
        armIn: 23,
        maxWeightLbs: 66,
      },
      {
        id: "cabinBaggage",
        name: "Cabin Baggage",
        armIn: 160,
        maxWeightLbs: 110,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 178,
        maxWeightLbs: 88,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 98,
    usableFuelGal: 50,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 2800,
        forwardLimitIn: 90,
        aftLimitIn: 100,
      },
      {
        weightLbs: 3400,
        forwardLimitIn: 90,
        aftLimitIn: 100,
      },
      {
        weightLbs: 3935,
        forwardLimitIn: 93,
        aftLimitIn: 100,
      },
    ],
    typicalEmpty: {
      weightLbs: 2844,
      armIn: 95.5,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical DA42 values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  PA44: {
    name: "Piper PA-44 Seminole",
    maxRampWeightLbs: 3816,
    maxTakeoffWeightLbs: 3800,
    maxLandingWeightLbs: 3800,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 85.5,
        maxWeightLbs: 400,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 85.5,
        maxWeightLbs: 400,
      },
      {
        id: "rearLeft",
        name: "Rear Left Passenger",
        armIn: 118.1,
        maxWeightLbs: 200,
      },
      {
        id: "rearRight",
        name: "Rear Right Passenger",
        armIn: 118.1,
        maxWeightLbs: 200,
      },
      {
        id: "noseBaggage",
        name: "Nose Baggage",
        armIn: 30,
        maxWeightLbs: 100,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 142.8,
        maxWeightLbs: 200,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 93.6,
    usableFuelGal: 110,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 2500,
        forwardLimitIn: 82,
        aftLimitIn: 93,
      },
      {
        weightLbs: 3200,
        forwardLimitIn: 82,
        aftLimitIn: 93,
      },
      {
        weightLbs: 3800,
        forwardLimitIn: 86,
        aftLimitIn: 93,
      },
    ],
    typicalEmpty: {
      weightLbs: 2600,
      armIn: 88,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical PA-44 Seminole values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  SR22: {
    name: "Cirrus SR22",
    maxRampWeightLbs: 3417,
    maxTakeoffWeightLbs: 3400,
    maxLandingWeightLbs: 3400,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 131,
        maxWeightLbs: 400,
      },
      {
        id: "copilot",
        name: "Front Passenger",
        armIn: 131,
        maxWeightLbs: 400,
      },
      {
        id: "rearLeft",
        name: "Rear Left Passenger",
        armIn: 172,
        maxWeightLbs: 200,
      },
      {
        id: "rearRight",
        name: "Rear Right Passenger",
        armIn: 172,
        maxWeightLbs: 200,
      },
      {
        id: "baggage",
        name: "Baggage",
        armIn: 208,
        maxWeightLbs: 130,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 151,
    usableFuelGal: 92,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 2100,
        forwardLimitIn: 137,
        aftLimitIn: 148,
      },
      {
        weightLbs: 2700,
        forwardLimitIn: 137,
        aftLimitIn: 148,
      },
      {
        weightLbs: 3400,
        forwardLimitIn: 141,
        aftLimitIn: 148,
      },
    ],
    typicalEmpty: {
      weightLbs: 2250,
      armIn: 142,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical SR22 values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  C208: {
    name: "Cessna 208B Grand Caravan",
    maxRampWeightLbs: 8785,
    maxTakeoffWeightLbs: 8750,
    maxLandingWeightLbs: 8500,
    maxZeroFuelWeightLbs: 7400,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 143,
        maxWeightLbs: 300,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 143,
        maxWeightLbs: 300,
      },
      {
        id: "row2Left",
        name: "Row 2 Left",
        armIn: 178,
        maxWeightLbs: 300,
      },
      {
        id: "row2Right",
        name: "Row 2 Right",
        armIn: 178,
        maxWeightLbs: 300,
      },
      {
        id: "row3Left",
        name: "Row 3 Left",
        armIn: 213,
        maxWeightLbs: 300,
      },
      {
        id: "row3Right",
        name: "Row 3 Right",
        armIn: 213,
        maxWeightLbs: 300,
      },
      {
        id: "row4Left",
        name: "Row 4 Left",
        armIn: 248,
        maxWeightLbs: 300,
      },
      {
        id: "row4Right",
        name: "Row 4 Right",
        armIn: 248,
        maxWeightLbs: 300,
      },
      {
        id: "cargoPod",
        name: "Cargo Pod",
        armIn: 195,
        maxWeightLbs: 350,
      },
      {
        id: "aftCargo",
        name: "Aft Cargo",
        armIn: 295,
        maxWeightLbs: 500,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 160,
    usableFuelGal: 335,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 4500,
        forwardLimitIn: 153,
        aftLimitIn: 168,
      },
      {
        weightLbs: 6500,
        forwardLimitIn: 153,
        aftLimitIn: 168,
      },
      {
        weightLbs: 8750,
        forwardLimitIn: 157,
        aftLimitIn: 168,
      },
    ],
    typicalEmpty: {
      weightLbs: 4570,
      armIn: 160,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical C208B values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  BE58: {
    name: "Beechcraft Baron 58",
    maxRampWeightLbs: 5524,
    maxTakeoffWeightLbs: 5500,
    maxLandingWeightLbs: 5400,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 81,
        maxWeightLbs: 400,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 81,
        maxWeightLbs: 400,
      },
      {
        id: "midLeft",
        name: "Mid Left",
        armIn: 117,
        maxWeightLbs: 300,
      },
      {
        id: "midRight",
        name: "Mid Right",
        armIn: 117,
        maxWeightLbs: 300,
      },
      {
        id: "aftLeft",
        name: "Aft Left",
        armIn: 143,
        maxWeightLbs: 200,
      },
      {
        id: "aftRight",
        name: "Aft Right",
        armIn: 143,
        maxWeightLbs: 200,
      },
      {
        id: "noseBaggage",
        name: "Nose Baggage",
        armIn: 22,
        maxWeightLbs: 300,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 165,
        maxWeightLbs: 400,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 80,
    usableFuelGal: 166,
    fuelDensityLbsPerGal: 6,
    cgEnvelope: [
      {
        weightLbs: 3500,
        forwardLimitIn: 74,
        aftLimitIn: 86,
      },
      {
        weightLbs: 4500,
        forwardLimitIn: 74,
        aftLimitIn: 86,
      },
      {
        weightLbs: 5500,
        forwardLimitIn: 77,
        aftLimitIn: 86,
      },
    ],
    typicalEmpty: {
      weightLbs: 3580,
      armIn: 82,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Baron 58 values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  PC12: {
    name: "Pilatus PC-12",
    maxRampWeightLbs: 10495,
    maxTakeoffWeightLbs: 10450,
    maxLandingWeightLbs: 9921,
    maxZeroFuelWeightLbs: 9039,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 170,
        maxWeightLbs: 300,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 170,
        maxWeightLbs: 300,
      },
      {
        id: "row2Left",
        name: "Row 2 Left",
        armIn: 210,
        maxWeightLbs: 300,
      },
      {
        id: "row2Right",
        name: "Row 2 Right",
        armIn: 210,
        maxWeightLbs: 300,
      },
      {
        id: "row3Left",
        name: "Row 3 Left",
        armIn: 250,
        maxWeightLbs: 300,
      },
      {
        id: "row3Right",
        name: "Row 3 Right",
        armIn: 250,
        maxWeightLbs: 300,
      },
      {
        id: "row4Left",
        name: "Row 4 Left",
        armIn: 290,
        maxWeightLbs: 300,
      },
      {
        id: "row4Right",
        name: "Row 4 Right",
        armIn: 290,
        maxWeightLbs: 300,
      },
      {
        id: "baggage",
        name: "Baggage",
        armIn: 330,
        maxWeightLbs: 500,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 192,
    usableFuelGal: 402,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 6000,
        forwardLimitIn: 188,
        aftLimitIn: 200,
      },
      {
        weightLbs: 8000,
        forwardLimitIn: 188,
        aftLimitIn: 200,
      },
      {
        weightLbs: 10450,
        forwardLimitIn: 192,
        aftLimitIn: 200,
      },
    ],
    typicalEmpty: {
      weightLbs: 6100,
      armIn: 195,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical PC-12 values. Verify with your specific aircraft POH.); not verified against an official document.",
  },
  C525: {
    name: "Cessna Citation CJ1/CJ1+",
    maxRampWeightLbs: 10700,
    maxTakeoffWeightLbs: 10600,
    maxLandingWeightLbs: 10000,
    maxZeroFuelWeightLbs: 8400,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 170,
        maxWeightLbs: 300,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 170,
        maxWeightLbs: 300,
      },
      {
        id: "pax1Left",
        name: "Passenger 1 Left",
        armIn: 220,
        maxWeightLbs: 300,
      },
      {
        id: "pax1Right",
        name: "Passenger 1 Right",
        armIn: 220,
        maxWeightLbs: 300,
      },
      {
        id: "pax2Left",
        name: "Passenger 2 Left",
        armIn: 260,
        maxWeightLbs: 300,
      },
      {
        id: "pax2Right",
        name: "Passenger 2 Right",
        armIn: 260,
        maxWeightLbs: 300,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 85,
        maxWeightLbs: 200,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 340,
        maxWeightLbs: 500,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 200,
    usableFuelGal: 388,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 6500,
        forwardLimitIn: 186,
        aftLimitIn: 202,
      },
      {
        weightLbs: 8500,
        forwardLimitIn: 186,
        aftLimitIn: 202,
      },
      {
        weightLbs: 10600,
        forwardLimitIn: 190,
        aftLimitIn: 202,
      },
    ],
    typicalEmpty: {
      weightLbs: 6840,
      armIn: 194,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical CJ1+ values. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  C560: {
    name: "Cessna Citation V/Ultra/Encore",
    maxRampWeightLbs: 16430,
    maxTakeoffWeightLbs: 16300,
    maxLandingWeightLbs: 15200,
    maxZeroFuelWeightLbs: 12500,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 260,
        maxWeightLbs: 300,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 260,
        maxWeightLbs: 300,
      },
      {
        id: "paxRow1",
        name: "Passenger Row 1 (2 pax)",
        armIn: 310,
        maxWeightLbs: 600,
      },
      {
        id: "paxRow2",
        name: "Passenger Row 2 (2 pax)",
        armIn: 350,
        maxWeightLbs: 600,
      },
      {
        id: "paxRow3",
        name: "Passenger Row 3 (2 pax)",
        armIn: 390,
        maxWeightLbs: 600,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 140,
        maxWeightLbs: 350,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 470,
        maxWeightLbs: 700,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 295,
    usableFuelGal: 620,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 9000,
        forwardLimitIn: 280,
        aftLimitIn: 305,
      },
      {
        weightLbs: 12000,
        forwardLimitIn: 280,
        aftLimitIn: 305,
      },
      {
        weightLbs: 16300,
        forwardLimitIn: 285,
        aftLimitIn: 305,
      },
    ],
    typicalEmpty: {
      weightLbs: 9200,
      armIn: 290,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Citation Encore values. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  C650: {
    name: "Cessna Citation III/VI/VII",
    maxRampWeightLbs: 23200,
    maxTakeoffWeightLbs: 23000,
    maxLandingWeightLbs: 17000,
    maxZeroFuelWeightLbs: 15000,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 340,
        maxWeightLbs: 300,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 340,
        maxWeightLbs: 300,
      },
      {
        id: "paxRow1",
        name: "Passenger Row 1 (2 pax)",
        armIn: 400,
        maxWeightLbs: 600,
      },
      {
        id: "paxRow2",
        name: "Passenger Row 2 (2 pax)",
        armIn: 450,
        maxWeightLbs: 600,
      },
      {
        id: "paxRow3",
        name: "Passenger Row 3 (2 pax)",
        armIn: 500,
        maxWeightLbs: 600,
      },
      {
        id: "paxRow4",
        name: "Passenger Row 4 (2 pax)",
        armIn: 550,
        maxWeightLbs: 400,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 180,
        maxWeightLbs: 500,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 620,
        maxWeightLbs: 850,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 385,
    usableFuelGal: 1119,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 12000,
        forwardLimitIn: 365,
        aftLimitIn: 395,
      },
      {
        weightLbs: 17000,
        forwardLimitIn: 365,
        aftLimitIn: 395,
      },
      {
        weightLbs: 23000,
        forwardLimitIn: 375,
        aftLimitIn: 395,
      },
    ],
    typicalEmpty: {
      weightLbs: 13700,
      armIn: 380,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Citation VII values. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  C750: {
    name: "Cessna Citation X",
    maxRampWeightLbs: 36400,
    maxTakeoffWeightLbs: 36100,
    maxLandingWeightLbs: 31800,
    maxZeroFuelWeightLbs: 24000,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 470,
        maxWeightLbs: 300,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 470,
        maxWeightLbs: 300,
      },
      {
        id: "paxFwd",
        name: "Forward Cabin (4 pax)",
        armIn: 530,
        maxWeightLbs: 1200,
      },
      {
        id: "paxMid",
        name: "Mid Cabin (4 pax)",
        armIn: 590,
        maxWeightLbs: 1200,
      },
      {
        id: "paxAft",
        name: "Aft Cabin (4 pax)",
        armIn: 650,
        maxWeightLbs: 800,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 280,
        maxWeightLbs: 500,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 750,
        maxWeightLbs: 1000,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 530,
    usableFuelGal: 1927,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 21000,
        forwardLimitIn: 500,
        aftLimitIn: 545,
      },
      {
        weightLbs: 28000,
        forwardLimitIn: 500,
        aftLimitIn: 545,
      },
      {
        weightLbs: 36100,
        forwardLimitIn: 510,
        aftLimitIn: 545,
      },
    ],
    typicalEmpty: {
      weightLbs: 21500,
      armIn: 520,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Citation X values. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  CL35: {
    name: "Bombardier Challenger 350",
    maxRampWeightLbs: 40850,
    maxTakeoffWeightLbs: 40600,
    maxLandingWeightLbs: 34250,
    maxZeroFuelWeightLbs: 28000,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew (2)",
        armIn: 15,
        maxWeightLbs: 600,
      },
      {
        id: "paxZone1",
        name: "Cabin Zone 1 (4 pax)",
        armIn: 38,
        maxWeightLbs: 1200,
      },
      {
        id: "paxZone2",
        name: "Cabin Zone 2 (4 pax)",
        armIn: 48,
        maxWeightLbs: 1200,
      },
      {
        id: "paxZone3",
        name: "Cabin Zone 3 (2 pax)",
        armIn: 58,
        maxWeightLbs: 600,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 8,
        maxWeightLbs: 500,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 75,
        maxWeightLbs: 1000,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 42,
    usableFuelGal: 1780,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 24000,
        forwardLimitIn: 28,
        aftLimitIn: 48,
      },
      {
        weightLbs: 32000,
        forwardLimitIn: 28,
        aftLimitIn: 48,
      },
      {
        weightLbs: 40600,
        forwardLimitIn: 32,
        aftLimitIn: 48,
      },
    ],
    typicalEmpty: {
      weightLbs: 24500,
      armIn: 42,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Challenger 350 values. CG in % MAC. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  GL5T: {
    name: "Bombardier Global 5000",
    maxRampWeightLbs: 93000,
    maxTakeoffWeightLbs: 92500,
    maxLandingWeightLbs: 78600,
    maxZeroFuelWeightLbs: 54000,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew (2)",
        armIn: 12,
        maxWeightLbs: 600,
      },
      {
        id: "cabinFwd",
        name: "Forward Cabin (6 pax)",
        armIn: 32,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinMid",
        name: "Mid Cabin (6 pax)",
        armIn: 45,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinAft",
        name: "Aft Cabin (4 pax)",
        armIn: 58,
        maxWeightLbs: 1200,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 5,
        maxWeightLbs: 800,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 80,
        maxWeightLbs: 2500,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 40,
    usableFuelGal: 5556,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 48000,
        forwardLimitIn: 22,
        aftLimitIn: 45,
      },
      {
        weightLbs: 70000,
        forwardLimitIn: 22,
        aftLimitIn: 45,
      },
      {
        weightLbs: 92500,
        forwardLimitIn: 28,
        aftLimitIn: 45,
      },
    ],
    typicalEmpty: {
      weightLbs: 48500,
      armIn: 38,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Global 5000 values. CG in % MAC. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  GLEX: {
    name: "Bombardier Global Express",
    maxRampWeightLbs: 100000,
    maxTakeoffWeightLbs: 99500,
    maxLandingWeightLbs: 78400,
    maxZeroFuelWeightLbs: 56000,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew (2)",
        armIn: 10,
        maxWeightLbs: 600,
      },
      {
        id: "cabinFwd",
        name: "Forward Cabin (6 pax)",
        armIn: 30,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinMid",
        name: "Mid Cabin (6 pax)",
        armIn: 42,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinAft",
        name: "Aft Cabin (6 pax)",
        armIn: 55,
        maxWeightLbs: 1800,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 3,
        maxWeightLbs: 1000,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 78,
        maxWeightLbs: 2800,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 38,
    usableFuelGal: 6138,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 52000,
        forwardLimitIn: 20,
        aftLimitIn: 44,
      },
      {
        weightLbs: 75000,
        forwardLimitIn: 20,
        aftLimitIn: 44,
      },
      {
        weightLbs: 99500,
        forwardLimitIn: 26,
        aftLimitIn: 44,
      },
    ],
    typicalEmpty: {
      weightLbs: 52000,
      armIn: 36,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Global Express values. CG in % MAC. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  G550: {
    name: "Gulfstream G550",
    maxRampWeightLbs: 91600,
    maxTakeoffWeightLbs: 91000,
    maxLandingWeightLbs: 75300,
    maxZeroFuelWeightLbs: 54500,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew (2)",
        armIn: 10,
        maxWeightLbs: 600,
      },
      {
        id: "cabinFwd",
        name: "Forward Cabin (6 pax)",
        armIn: 28,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinMid",
        name: "Mid Cabin (6 pax)",
        armIn: 42,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinAft",
        name: "Aft Cabin (6 pax)",
        armIn: 56,
        maxWeightLbs: 1800,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 5,
        maxWeightLbs: 800,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 75,
        maxWeightLbs: 2500,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 38,
    usableFuelGal: 6119,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 48000,
        forwardLimitIn: 18,
        aftLimitIn: 42,
      },
      {
        weightLbs: 70000,
        forwardLimitIn: 18,
        aftLimitIn: 42,
      },
      {
        weightLbs: 91000,
        forwardLimitIn: 24,
        aftLimitIn: 42,
      },
    ],
    typicalEmpty: {
      weightLbs: 48000,
      armIn: 35,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical G550 values. CG in % MAC. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  G650: {
    name: "Gulfstream G650",
    maxRampWeightLbs: 100200,
    maxTakeoffWeightLbs: 99600,
    maxLandingWeightLbs: 83500,
    maxZeroFuelWeightLbs: 60500,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew (2)",
        armIn: 8,
        maxWeightLbs: 600,
      },
      {
        id: "cabinFwd",
        name: "Forward Cabin (6 pax)",
        armIn: 26,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinMid",
        name: "Mid Cabin (6 pax)",
        armIn: 40,
        maxWeightLbs: 1800,
      },
      {
        id: "cabinAft",
        name: "Aft Cabin (7 pax)",
        armIn: 54,
        maxWeightLbs: 2100,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 4,
        maxWeightLbs: 1000,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 72,
        maxWeightLbs: 2800,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 36,
    usableFuelGal: 6950,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 54000,
        forwardLimitIn: 16,
        aftLimitIn: 40,
      },
      {
        weightLbs: 75000,
        forwardLimitIn: 16,
        aftLimitIn: 40,
      },
      {
        weightLbs: 99600,
        forwardLimitIn: 22,
        aftLimitIn: 40,
      },
    ],
    typicalEmpty: {
      weightLbs: 54000,
      armIn: 32,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical G650 values. CG in % MAC. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  E55P: {
    name: "Embraer Phenom 300",
    maxRampWeightLbs: 18519,
    maxTakeoffWeightLbs: 18387,
    maxLandingWeightLbs: 17130,
    maxZeroFuelWeightLbs: 14550,
    stations: [
      {
        id: "pilot",
        name: "Pilot",
        armIn: 255,
        maxWeightLbs: 300,
      },
      {
        id: "copilot",
        name: "Copilot",
        armIn: 255,
        maxWeightLbs: 300,
      },
      {
        id: "paxRow1",
        name: "Passenger Row 1 (2 pax)",
        armIn: 310,
        maxWeightLbs: 600,
      },
      {
        id: "paxRow2",
        name: "Passenger Row 2 (2 pax)",
        armIn: 355,
        maxWeightLbs: 600,
      },
      {
        id: "paxRow3",
        name: "Passenger Row 3 (2 pax)",
        armIn: 400,
        maxWeightLbs: 500,
      },
      {
        id: "fwdBaggage",
        name: "Forward Baggage",
        armIn: 130,
        maxWeightLbs: 330,
      },
      {
        id: "aftBaggage",
        name: "Aft Baggage",
        armIn: 480,
        maxWeightLbs: 484,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 300,
    usableFuelGal: 580,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 11500,
        forwardLimitIn: 280,
        aftLimitIn: 310,
      },
      {
        weightLbs: 14500,
        forwardLimitIn: 280,
        aftLimitIn: 310,
      },
      {
        weightLbs: 18387,
        forwardLimitIn: 288,
        aftLimitIn: 310,
      },
    ],
    typicalEmpty: {
      weightLbs: 11550,
      armIn: 295,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical Phenom 300 values. Verify with your specific aircraft AFM.); not verified against an official document.",
  },
  B738: {
    name: "Boeing 737-800",
    maxRampWeightLbs: 174700,
    maxTakeoffWeightLbs: 174200,
    maxLandingWeightLbs: 146300,
    maxZeroFuelWeightLbs: 138300,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew",
        armIn: 8,
        maxWeightLbs: 600,
      },
      {
        id: "cabinCrew",
        name: "Cabin Crew (4)",
        armIn: 35,
        maxWeightLbs: 800,
      },
      {
        id: "paxFwd",
        name: "Forward Cabin (rows 1-15)",
        armIn: 22,
      },
      {
        id: "paxAft",
        name: "Aft Cabin (rows 16-30)",
        armIn: 42,
      },
      {
        id: "fwdCargo",
        name: "Forward Cargo Hold",
        armIn: 18,
        maxWeightLbs: 7500,
      },
      {
        id: "aftCargo",
        name: "Aft Cargo Hold",
        armIn: 52,
        maxWeightLbs: 9500,
      },
      {
        id: "bulkCargo",
        name: "Bulk Cargo",
        armIn: 68,
        maxWeightLbs: 3000,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 28,
    usableFuelGal: 6875,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 90000,
        forwardLimitIn: 14,
        aftLimitIn: 33,
      },
      {
        weightLbs: 130000,
        forwardLimitIn: 14,
        aftLimitIn: 33,
      },
      {
        weightLbs: 174200,
        forwardLimitIn: 17,
        aftLimitIn: 33,
      },
    ],
    typicalEmpty: {
      weightLbs: 91300,
      armIn: 25,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical B737-800 values. CG in % MAC. Actual limits depend on configuration. Use airline load sheet for operations.); not verified against an official document.",
  },
  A320: {
    name: "Airbus A320-200",
    maxRampWeightLbs: 172700,
    maxTakeoffWeightLbs: 172000,
    maxLandingWeightLbs: 145500,
    maxZeroFuelWeightLbs: 137000,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew",
        armIn: 10,
        maxWeightLbs: 600,
      },
      {
        id: "cabinCrew",
        name: "Cabin Crew (4)",
        armIn: 38,
        maxWeightLbs: 800,
      },
      {
        id: "paxFwd",
        name: "Forward Cabin (rows 1-14)",
        armIn: 24,
      },
      {
        id: "paxAft",
        name: "Aft Cabin (rows 15-30)",
        armIn: 45,
      },
      {
        id: "fwdCargo",
        name: "Forward Cargo Hold",
        armIn: 16,
        maxWeightLbs: 7500,
      },
      {
        id: "aftCargo",
        name: "Aft Cargo Hold",
        armIn: 55,
        maxWeightLbs: 10000,
      },
      {
        id: "bulkCargo",
        name: "Bulk Cargo",
        armIn: 70,
        maxWeightLbs: 3400,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 30,
    usableFuelGal: 6400,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 93000,
        forwardLimitIn: 17,
        aftLimitIn: 38,
      },
      {
        weightLbs: 135000,
        forwardLimitIn: 17,
        aftLimitIn: 38,
      },
      {
        weightLbs: 172000,
        forwardLimitIn: 22,
        aftLimitIn: 38,
      },
    ],
    typicalEmpty: {
      weightLbs: 93500,
      armIn: 28,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical A320-200 values. CG in % MAC. Actual limits depend on configuration. Use airline load sheet for operations.); not verified against an official document.",
  },
  A321: {
    name: "Airbus A321-200",
    maxRampWeightLbs: 206800,
    maxTakeoffWeightLbs: 206000,
    maxLandingWeightLbs: 171500,
    maxZeroFuelWeightLbs: 161000,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew",
        armIn: 8,
        maxWeightLbs: 600,
      },
      {
        id: "cabinCrew",
        name: "Cabin Crew (5)",
        armIn: 40,
        maxWeightLbs: 1000,
      },
      {
        id: "paxFwd",
        name: "Forward Cabin (rows 1-18)",
        armIn: 22,
      },
      {
        id: "paxAft",
        name: "Aft Cabin (rows 19-40)",
        armIn: 48,
      },
      {
        id: "fwdCargo",
        name: "Forward Cargo Hold",
        armIn: 14,
        maxWeightLbs: 9500,
      },
      {
        id: "aftCargo",
        name: "Aft Cargo Hold",
        armIn: 58,
        maxWeightLbs: 12000,
      },
      {
        id: "bulkCargo",
        name: "Bulk Cargo",
        armIn: 75,
        maxWeightLbs: 4000,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 32,
    usableFuelGal: 7985,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 105000,
        forwardLimitIn: 18,
        aftLimitIn: 40,
      },
      {
        weightLbs: 155000,
        forwardLimitIn: 18,
        aftLimitIn: 40,
      },
      {
        weightLbs: 206000,
        forwardLimitIn: 24,
        aftLimitIn: 40,
      },
    ],
    typicalEmpty: {
      weightLbs: 106000,
      armIn: 30,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical A321-200 values. CG in % MAC. Actual limits depend on configuration. Use airline load sheet for operations.); not verified against an official document.",
  },
  B77W: {
    name: "Boeing 777-300ER",
    maxRampWeightLbs: 776000,
    maxTakeoffWeightLbs: 775000,
    maxLandingWeightLbs: 554000,
    maxZeroFuelWeightLbs: 524000,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew",
        armIn: 5,
        maxWeightLbs: 600,
      },
      {
        id: "cabinCrew",
        name: "Cabin Crew (12)",
        armIn: 35,
        maxWeightLbs: 2400,
      },
      {
        id: "paxFwd",
        name: "Forward Cabin",
        armIn: 18,
      },
      {
        id: "paxMid",
        name: "Mid Cabin",
        armIn: 35,
      },
      {
        id: "paxAft",
        name: "Aft Cabin",
        armIn: 52,
      },
      {
        id: "fwdCargo",
        name: "Forward Cargo Hold",
        armIn: 12,
        maxWeightLbs: 35000,
      },
      {
        id: "aftCargo",
        name: "Aft Cargo Hold",
        armIn: 58,
        maxWeightLbs: 45000,
      },
      {
        id: "bulkCargo",
        name: "Bulk Cargo",
        armIn: 75,
        maxWeightLbs: 15000,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 30,
    usableFuelGal: 47890,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 370000,
        forwardLimitIn: 14,
        aftLimitIn: 35,
      },
      {
        weightLbs: 550000,
        forwardLimitIn: 14,
        aftLimitIn: 35,
      },
      {
        weightLbs: 775000,
        forwardLimitIn: 19,
        aftLimitIn: 35,
      },
    ],
    typicalEmpty: {
      weightLbs: 370000,
      armIn: 28,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical B777-300ER values. CG in % MAC. Use airline load sheet for operations.); not verified against an official document.",
  },
  B744: {
    name: "Boeing 747-400",
    maxRampWeightLbs: 877000,
    maxTakeoffWeightLbs: 875000,
    maxLandingWeightLbs: 630000,
    maxZeroFuelWeightLbs: 542500,
    stations: [{ id: "payload", name: "Passengers, baggage and cargo" }],
    combinedLimits: [],
    usableFuelGal: 57065,
    fuelDensityLbsPerGal: 6.7,
    typicalEmpty: { weightLbs: 394088 },
    source:
      "Boeing 747-400 Airplane Characteristics for Airport Planning, D6-58326-1 Rev F (December 2024), 2.1.1: the 875,000 lb takeoff weight variant (CF6-80C2B1), with the optional 630,000 lb landing and 542,500 lb zero-fuel weights; spec OEW (400 seats, three classes); usable fuel with the optional tail tank. Weights only: Boeing publishes no CG envelope or station arms, so the CG is not checked. Other weight variants exist: check the AFM and the aircraft's weight certificate.",
  },
  B748: {
    name: "Boeing 747-8",
    maxRampWeightLbs: 990000,
    maxTakeoffWeightLbs: 987000,
    maxLandingWeightLbs: 688000,
    maxZeroFuelWeightLbs: 651000,
    stations: [{ id: "payload", name: "Passengers, baggage and cargo" }],
    combinedLimits: [],
    usableFuelGal: 63034,
    fuelDensityLbsPerGal: 6.7,
    typicalEmpty: { weightLbs: 485300 },
    source:
      "Boeing 747-8 Airplane Characteristics for Airport Planning, D6-58326-3 Rev E (January 2026), 2.1.2 (747-8 passenger): design weights, estimated OEW, usable fuel including the tail tank. Weights only: Boeing publishes no CG envelope or station arms, so the CG is not checked. Check the AFM and the aircraft's weight certificate.",
  },
  E190: {
    name: "Embraer E190",
    maxRampWeightLbs: 114860,
    maxTakeoffWeightLbs: 114200,
    maxLandingWeightLbs: 101000,
    maxZeroFuelWeightLbs: 93500,
    stations: [
      {
        id: "cockpit",
        name: "Cockpit Crew",
        armIn: 8,
        maxWeightLbs: 600,
      },
      {
        id: "cabinCrew",
        name: "Cabin Crew (3)",
        armIn: 38,
        maxWeightLbs: 600,
      },
      {
        id: "paxFwd",
        name: "Forward Cabin (rows 1-12)",
        armIn: 22,
      },
      {
        id: "paxAft",
        name: "Aft Cabin (rows 13-25)",
        armIn: 45,
      },
      {
        id: "fwdCargo",
        name: "Forward Cargo Hold",
        armIn: 15,
        maxWeightLbs: 4000,
      },
      {
        id: "aftCargo",
        name: "Aft Cargo Hold",
        armIn: 55,
        maxWeightLbs: 5500,
      },
    ],
    combinedLimits: [],
    fuelArmIn: 28,
    usableFuelGal: 3500,
    fuelDensityLbsPerGal: 6.7,
    cgEnvelope: [
      {
        weightLbs: 62000,
        forwardLimitIn: 15,
        aftLimitIn: 35,
      },
      {
        weightLbs: 90000,
        forwardLimitIn: 15,
        aftLimitIn: 35,
      },
      {
        weightLbs: 114200,
        forwardLimitIn: 18,
        aftLimitIn: 35,
      },
    ],
    typicalEmpty: {
      weightLbs: 62500,
      armIn: 26,
    },
    source:
      "Typical values from the original ai-aero-tools profile (Typical E190 values. CG in % MAC. Use airline load sheet for operations.); not verified against an official document.",
  },
};

/**
 * Typical cruise fuel flow by ICAO type designator, pounds per hour: the middle of the range in the
 * original get_aircraft_performance reference table (total for multi-engine aircraft). Props, and the
 * jets EUROCONTROL's table lacks; the jets it covers are in typical-fuel-flow.ts, which wins.
 */
export const TYPICAL_CRUISE_FUEL_FLOW_PPH: Record<string, number> = {
  C172: 54,
  C182: 78,
  P28A: 54,
  PA28: 54,
  SR22: 96,
  PA34: 132,
  BE58: 168,
  PC12: 300,
  BE20: 550,
  B350: 700,
  AT43: 900,
  AT45: 900,
  AT72: 900,
  AT76: 900,
  G550: 2500,
};

export const TYPICAL_PROFILES_SOURCE =
  "Typical values from the original ai-aero-tools profiles; not verified against the POH/AFM or a type-certificate data sheet.";
