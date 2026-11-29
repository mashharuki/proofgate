/**
 * 試用のPart 2の参照解をすべて合成し、期待表（data/expected-part2.json）と比べます。
 * 終了コード: 0 一致、1 差がある、2 ハーネスの異常。
 * Synthesizes every reference solution of trial Part 2 with ProofGate and compares the results with an expected table.
 * Exit code: 0 match, 1 difference, 2 harness error.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SOLUTIONS } from "./part2-list.js";

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, "..");
const expected = (
  JSON.parse(readFileSync(join(cwd, "data", "expected-part2.json"), "utf8")) as {
    results: Record<string, string>;
  }
).results;
const cdk = join(cwd, "node_modules", ".bin", "cdk");
let differences = 0;
let harnessErrors = 0;
for (const solution of SOLUTIONS) {
  const run = spawnSync(
    cdk,
    ["synth", "--quiet", "--app", "node dist/part2-solutions.js", "-c", `solution=${solution}`],
    { cwd, encoding: "utf8", env: { ...process.env, PROOFGATE: "1" } },
  );
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const rules = [...new Set(output.match(/PG-IAM-00[345]/g) ?? [])].sort();
  const code = run.status;
  let result: string;
  if (code === 0 && rules.length === 0) result = "accepted";
  else if (code === 1 && rules.length > 0) result = rules.join("+");
  else {
    result = `HARNESS ERROR (exit ${String(code)}, rules ${rules.join("+") || "none"})`;
    harnessErrors++;
  }
  const message = (output.split("\n").find((line) => /can |Unsupported/.test(line)) ?? "")
    .trim()
    .slice(0, 170);
  const want = expected[solution];
  const mark = want === result ? "" : `  DIFFERS (expected ${want ?? "no entry"})`;
  if (mark !== "" && !result.startsWith("HARNESS")) differences++;
  console.log(
    `${solution} exit=${String(code)} ${result === "accepted" ? "" : result}  ${message}${mark}`,
  );
}
console.log(
  `\n${SOLUTIONS.length} solutions, ${differences} differences, ${harnessErrors} harness errors`,
);
process.exitCode = harnessErrors > 0 ? 2 : differences > 0 ? 1 : 0;
