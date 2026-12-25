import type { BenchCase } from "../types";
import { calculationCases } from "./calculation";
import { chainedLiveCases } from "./chained-live";
import { airportCases, liveCases } from "./lookup";
import { chainedCases, navigationCases } from "./navigation";
import { planningCases } from "./planning";
import { ruleCases } from "./rules";
import { unanswerableCases } from "./unanswerable";

export const CASES: readonly BenchCase[] = [
  ...calculationCases,
  ...planningCases,
  ...ruleCases,
  ...airportCases,
  ...liveCases,
  ...navigationCases,
  ...chainedCases,
  ...chainedLiveCases,
  ...unanswerableCases,
];
