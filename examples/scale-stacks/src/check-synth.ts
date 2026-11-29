/**
 * Plain `cdk synth` (no ProofGate) of every variant at scale S and of baseline at every scale.
 * Prints exit code, seconds, and the number of roles, Statements, and template bytes. ProofGate is not run.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCALES, VARIANTS } from "./config.js";

const cwd = process.cwd();
const cli = join(cwd, "node_modules/.bin/cdk");

function run(scale: string, variant: string): void {
  const out = mkdtempSync(join(tmpdir(), "scale-"));
  const t0 = Date.now();
  const r = spawnSync(
    cli,
    ["synth", "--quiet", "-o", out, "-c", `scale=${scale}`, "-c", `variant=${variant}`],
    {
      cwd,
      encoding: "utf8",
      env: { ...process.env, PROOFGATE: "" },
    },
  );
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  let roles = 0;
  let statements = 0;
  let bytes = 0;
  for (const f of readdirSync(out).filter((n) => n.endsWith(".template.json"))) {
    const text = readFileSync(join(out, f), "utf8");
    bytes += text.length;
    const res =
      (
        JSON.parse(text) as {
          Resources?: Record<string, { Type: string; Properties?: Record<string, unknown> }>;
        }
      ).Resources ?? {};
    for (const x of Object.values(res)) {
      if (x.Type === "AWS::IAM::Role") roles++;
      const doc = (x.Properties?.PolicyDocument ?? undefined) as
        | { Statement?: unknown[] }
        | undefined;
      if (x.Type === "AWS::IAM::Policy" && doc?.Statement) statements += doc.Statement.length;
    }
  }
  console.log(
    `${scale}\t${variant}\texit=${r.status}\t${secs}s\troles=${roles}\tpolicyStatements=${statements}\tbytes=${bytes}`,
  );
  if (r.status !== 0) console.log((r.stderr ?? "").split("\n").slice(0, 8).join("\n"));
}

for (const variant of VARIANTS) run("S", variant);
for (const scale of Object.keys(SCALES)) if (scale !== "S") run(scale, "baseline");
