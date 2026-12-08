// Type-checks with tsconfig.strict.json (noUncheckedIndexedAccess) and fails on errors inside the reviewed scope
// (review-scope.json). Errors elsewhere are ignored until their domain is reviewed.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { relative } from "node:path";

const { reviewedPaths } = JSON.parse(readFileSync("review-scope.json", "utf8")) as {
  reviewedPaths: string[];
};

function isReviewed(file: string): boolean {
  return reviewedPaths.some((pattern) =>
    pattern.endsWith("/**") ? file.startsWith(pattern.slice(0, -2)) : file === pattern,
  );
}

const tsc = spawnSync("npx", ["tsc", "-p", "tsconfig.strict.json", "--pretty", "false"], {
  encoding: "utf8",
});
const errors = `${tsc.stdout}${tsc.stderr}`
  .split("\n")
  .filter((line) => /^\S.*\(\d+,\d+\): error TS/.test(line))
  .filter((line) => isReviewed(relative(process.cwd(), line.slice(0, line.indexOf("(")))));

if (errors.length > 0) {
  console.error(
    `Strict type errors in the reviewed scope (${errors.length}):\n${errors.join("\n")}`,
  );
  process.exit(1);
}
console.log(`Strict types OK in the reviewed scope (${reviewedPaths.length} patterns).`);
