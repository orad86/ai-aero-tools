import type { BenchCase } from "../types";
import { calculationCases } from "./calculation";
import { airportCases, liveCases } from "./lookup";
import { planningCases } from "./planning";
import { ruleCases } from "./rules";
import { unanswerableCases } from "./unanswerable";

export const CASES: readonly BenchCase[] = [
  ...calculationCases,
  ...planningCases,
  ...ruleCases,
  ...airportCases,
  ...liveCases,
  ...unanswerableCases,
];
