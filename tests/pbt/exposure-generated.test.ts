import { join } from "node:path";
import { evaluate, generateLean, unknownRoleFindings } from "@proofgate-cdk/core";
import type {
  ExposureModel,
  ProofGateConfig,
  RoleModel,
  StackModel,
  StatementModel,
} from "@proofgate-cdk/model";
import { describe, expect, it } from "vitest";
import { tsVerdict } from "./support/compare.js";
import { readConfig } from "./support/config.js";
import { type BatchCase, runBatch } from "./support/lean-batch.js";
import { oracleUnknownExposures, oracleVerdict } from "./support/oracle.js";
import { createRng } from "./support/prng.js";

// spec proofgate-coverage-expansion, Step 3: generated models with public exposures (PG-IAM-006), on a separate random stream
// (seed xor STREAM). The independent oracle, the evaluator, and Lean must agree on every Case. Letter-case variants are not
// generated (the evaluator ignores case on purpose; the oracle does not).
// 別の乱数ストリームで、公開された主体のモデルを作り、オラクル・評価器・Leanの一致を確かめます。
const STREAM = 0xe4905ed;
// spec proofgate-coverage-expansion, Step 4: public bucket policy statements, on their own stream so that the Cases of the
// first stream do not change.
// 公開されたバケットポリシーのStatementを、別のストリームで足します。最初のストリームのCaseは変わりません。
const STREAM_POLICY = 0xb0c4e71;
const cfg = readConfig();
const CASES = Math.min(cfg.cases, 600);
const ACTIONS = [
  "s3:GetObject",
  "s3:PutObject",
  "s3:ListBucket",
  "s3:*",
  "*",
  "s3:GetBucketLocation",
  "logs:PutLogEvents",
] as const;
const RESOURCES = [
  "arn:aws:s3:::protected-bucket/*",
  "arn:aws:s3:::protected-bucket/public/*",
  "arn:aws:s3:::protected-bucket/a.txt",
  "arn:aws:s3:::protected-bucket",
  "arn:aws:s3:::other/*",
  "arn:aws:s3:::*",
  "*",
] as const;
const POLICY_ACTIONS = [
  "s3:GetObject",
  "s3:PutObject",
  "s3:ListBucket",
  "s3:GetBucketLocation",
  "s3:PutBucketPolicy",
  "s3:*",
  "*",
  "logs:PutLogEvents",
] as const;
const POLICY_RESOURCES = [
  "arn:aws:s3:::protected-bucket/*",
  "arn:aws:s3:::protected-bucket/public/*",
  "arn:aws:s3:::protected-bucket",
  "arn:aws:s3:::other/*",
  "arn:aws:s3:::*",
  "arn:aws:s3:::*/*",
  "*",
] as const;
function policyExposures(rng: ReturnType<typeof createRng>): ExposureModel[] {
  return Array.from({ length: rng.int(1, 3) }, (_, i) => ({
    logicalId: rng.pick(["PolicyA", "PolicyB"]),
    kind: "s3-bucket-policy" as const,
    statements: [
      {
        effect: "Allow" as const,
        actions: [rng.pick(POLICY_ACTIONS)],
        resources: [rng.pick(POLICY_RESOURCES)],
        sourcePath: `Resources.Policy.Properties.PolicyDocument.Statement[${i}]`,
      },
    ],
    ...(rng.chance(0.25) ? { conditional: true } : {}),
    sourcePath: `Resources.Policy.Properties.PolicyDocument.Statement[${i}]`,
  }));
}
function buildCase(
  index: number,
  policies = false,
): { model: StackModel; config: ProofGateConfig } {
  const rng = createRng(cfg.seed ^ (policies ? STREAM_POLICY : STREAM), index);
  const ids = ["RoleA", "RoleB", "RoleC"].slice(0, rng.int(1, 3));
  const roles: RoleModel[] = ids.map((id) => {
    const statements: StatementModel[] = Array.from({ length: rng.int(1, 3) }, (_, i) => ({
      effect: "Allow",
      actions: [rng.pick(ACTIONS)],
      resources: [rng.pick(RESOURCES)],
      sourcePath: `Resources.${id}.Properties.Policies[0].PolicyDocument.Statement[${i}]`,
    }));
    return {
      logicalId: id,
      roleName: `role-${id.toLowerCase()}`,
      trustServices: ["ecs-tasks.amazonaws.com"],
      statements,
    };
  });
  const exposures: ExposureModel[] = Array.from({ length: rng.int(0, 3) }, (_, i) => {
    const unknown = rng.chance(0.15);
    return {
      logicalId: `Attach${i}`,
      kind: "cognito-guest-role" as const,
      ...(rng.chance(0.7) ? { poolLogicalId: "Pool" } : {}),
      ...(unknown
        ? { roleUnknown: true }
        : { roleLogicalId: rng.chance(0.1) ? "Missing" : rng.pick(ids) }),
      sourcePath: `Resources.Attach${i}.Properties.Roles.unauthenticated`,
    };
  });
  const config: ProofGateConfig = {
    protectedBucketArns: rng.chance(0.2)
      ? ["arn:aws:s3:::protected-bucket", "arn:aws:s3:::second"]
      : ["arn:aws:s3:::protected-bucket"],
    ...(rng.chance(0.2) ? { allowedPassRoleTargets: [rng.pick(ids)] } : {}),
  };
  return {
    model: {
      version: "1",
      roles,
      exposures: policies ? [...exposures, ...policyExposures(rng)] : exposures,
    },
    config,
  };
}

describe.each([
  ["public exposures (generated, separate stream)", false],
  ["public exposures with bucket policy statements (generated, own stream)", true],
] as const)("%s", (_title, policies) => {
  const cases = Array.from({ length: CASES }, (_, index) => ({
    index,
    ...buildCase(index, policies),
  }));
  it("the oracle and the evaluator agree on every Case, in both verdicts", () => {
    const seen = new Set<string>();
    for (const c of cases) {
      if (cfg.only !== undefined && cfg.only !== c.index) continue;
      const oracle = oracleVerdict(c.model, c.config);
      seen.add(oracle);
      expect(tsVerdict(evaluate(c.model, c.config)), `case ${c.index}`).toBe(oracle);
      expect(unknownRoleFindings(c.model, c.config).length, `case ${c.index} unknown`).toBe(
        oracleUnknownExposures(c.model, c.config).length,
      );
    }
    expect([...seen].sort()).toEqual(["safe", "unsafe"]);
  });
  it("reaches both a finding and a rejection for an unknown role", () => {
    expect(cases.some((c) => oracleUnknownExposures(c.model, c.config).length > 0)).toBe(true);
    expect(cases.some((c) => oracleUnknownExposures(c.model, c.config).length === 0)).toBe(true);
  });
  it("Lean agrees with the evaluator on every Case, in one launch", () => {
    const batch: BatchCase[] = cases.map((c) => ({
      id: c.index,
      model: c.model,
      config: c.config,
      ts: tsVerdict(evaluate(c.model, c.config)),
    }));
    const result = runBatch(batch, generateLean, {
      leanDirectory: join(process.cwd(), "packages/cdk-plugin/lean"),
    });
    expect(result.failed.size).toBe(0);
    for (const b of batch) expect(result.verdicts.get(b.id), String(b.id)).toBe(b.ts);
  }, 300_000);
});
