/**
 * Measures every (scale, variant) pair: plain `cdk synth`, then `PROOFGATE=1 cdk synth`, twice each.
 * Results are appended to data/results.json (runs already recorded are skipped, so it can be resumed).
 * Usage: node dist/measure.js [--only scale/variant,...] [--reps 2]
 */
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCALES, VARIANTS } from "./config.js";

const LIMIT_MS = 900_000;
const cwd = process.cwd();
const cli = join(cwd, "node_modules/.bin/cdk");
const resultsPath = join(cwd, "data/results.json");

interface Run {
  app: string;
  scale: string;
  variant: string;
  mode: "plain" | "proofgate";
  rep: number;
  exitCode: number | null;
  timedOut: boolean; // our 900 s limit
  seconds: number;
  ruleIds: string[];
  methodLines: string[];
  proofgateTimeoutText: boolean; // output mentions a time limit
  roles: number;
  policyStatements: number;
  templateBytes: number;
  stderr: string;
  stdout: string;
}

const XL_VARIANTS = [
  "baseline",
  "passrole-lambda",
  "per-service-deploy",
  "implicit-codebuild-startbuild",
];

// 'as-written': the app as the team wrote it. 'adapted': the batch state machine without EcsRunTask (see REPORT.md).
function matrix(): Array<[string, string, string]> {
  const pairs: Array<[string, string, string]> = [];
  for (const app of ["as-written", "adapted"]) {
    for (const scale of Object.keys(SCALES)) {
      const all =
        app === "adapted" && scale !== "XL"
          ? VARIANTS
          : scale === "S" && app === "as-written"
            ? VARIANTS
            : undefined;
      for (const v of all ?? (scale === "XL" && app === "adapted" ? XL_VARIANTS : ["baseline"]))
        pairs.push([app, scale, v]);
    }
  }
  return pairs;
}

function count(out: string): Pick<Run, "roles" | "policyStatements" | "templateBytes"> {
  let roles = 0;
  let policyStatements = 0;
  let templateBytes = 0;
  if (!existsSync(out)) return { roles, policyStatements, templateBytes };
  for (const f of readdirSync(out).filter((n) => n.endsWith(".template.json"))) {
    const text = readFileSync(join(out, f), "utf8");
    templateBytes += Buffer.byteLength(text);
    const res =
      (
        JSON.parse(text) as {
          Resources?: Record<
            string,
            { Type: string; Properties?: { PolicyDocument?: { Statement?: unknown[] } } }
          >;
        }
      ).Resources ?? {};
    for (const x of Object.values(res)) {
      if (x.Type === "AWS::IAM::Role") roles++;
      if (x.Type === "AWS::IAM::Policy")
        policyStatements += x.Properties?.PolicyDocument?.Statement?.length ?? 0;
    }
  }
  return { roles, policyStatements, templateBytes };
}

function execute(
  app: string,
  scale: string,
  variant: string,
  mode: Run["mode"],
  rep: number,
): Promise<Run> {
  const out = mkdtempSync(join(tmpdir(), "scale-m-"));
  const args = [
    "synth",
    "--quiet",
    "-o",
    out,
    "-c",
    `scale=${scale}`,
    "-c",
    `variant=${variant}`,
    "-c",
    `batch=${app}`,
  ];
  const env = { ...process.env, PROOFGATE: mode === "proofgate" ? "1" : "" };
  return new Promise((resolve) => {
    const t0 = Date.now();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const child: ChildProcess = spawn(cli, args, { cwd, env, detached: true });
    child.stdout?.on("data", (d) => {
      stdout += d;
    });
    child.stderr?.on("data", (d) => {
      stderr += d;
    });
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {}
    }, LIMIT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      const all = `${stdout}\n${stderr}`;
      const run: Run = {
        app,
        scale,
        variant,
        mode,
        rep,
        exitCode: timedOut ? null : code,
        timedOut,
        seconds: (Date.now() - t0) / 1000,
        ruleIds: [...new Set(all.match(/PG-IAM-\d{3}/g) ?? [])].sort(),
        methodLines: all
          .split("\n")
          .filter((l) => /checked by|native_decide|decide \+kernel/.test(l)),
        proofgateTimeoutText: /time limit|timed out|timeout/i.test(all),
        ...count(out),
        stderr,
        stdout,
      };
      rmSync(out, { recursive: true, force: true });
      resolve(run);
    });
  });
}

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const only = opt("--only")?.split(",");
const reps = Number(opt("--reps") ?? 2);
const runs: Run[] = existsSync(resultsPath)
  ? (JSON.parse(readFileSync(resultsPath, "utf8")) as { runs: Run[] }).runs
  : [];
const done = (r: Run, a: string, s: string, v: string, m: string, rep: number): boolean =>
  r.app === a && r.scale === s && r.variant === v && r.mode === m && r.rep === rep;

for (const [app, scale, variant] of matrix()) {
  if (only && !only.includes(`${app}/${scale}/${variant}`)) continue;
  for (let rep = 1; rep <= reps; rep++) {
    for (const mode of ["plain", "proofgate"] as const) {
      if (runs.some((r) => done(r, app, scale, variant, mode, rep))) continue;
      const run = await execute(app, scale, variant, mode, rep);
      runs.push(run);
      writeFileSync(
        resultsPath,
        `${JSON.stringify({ proofgate: "main", limitSeconds: LIMIT_MS / 1000, runs }, null, 1)}\n`,
      );
      console.log(
        `${app}\t${scale}\t${variant}\t${mode}#${rep}\texit=${run.exitCode}${run.timedOut ? " TIMEOUT" : ""}\t${run.seconds.toFixed(1)}s\t${run.ruleIds.join(",")}\t${run.methodLines.length ? "method" : ""}`,
      );
    }
  }
}
