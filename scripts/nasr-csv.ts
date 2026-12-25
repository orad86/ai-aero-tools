// Shared by the scripts that read the FAA NASR 28-day subscription CSV files.

import { readFileSync } from "node:fs";

export type Row = Record<string, string>;

/** The value of a required `--name value` argument. */
export function argument(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value) throw new Error(`Missing --${name}. See the usage at the top of this script.`);
  return value;
}

/** Rows of a NASR CSV file as records keyed by its header. */
export function readCsv(path: string): Row[] {
  const text = readFileSync(path, "utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "");
  const [header = "", ...lines] = text.trim().split("\n");
  const split = (line: string) =>
    line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((cell) => cell.replace(/^"|"$/g, "").trim());
  const keys = split(header);
  return lines.map((line) => {
    const cells = split(line);
    return Object.fromEntries(keys.map((key, index) => [key, cells[index] ?? ""]));
  });
}
