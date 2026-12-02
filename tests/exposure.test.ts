import { join } from "node:path";
import { evaluate, generateLean, unknownRoleFindings } from "@proofgate-cdk/core";
import { extractStack } from "@proofgate-cdk/extractor";
import type { ExposureModel, ProofGateConfig, RoleModel, StackModel } from "@proofgate-cdk/model";
import { describe, expect, it } from "vitest";
import { tsVerdict } from "./pbt/support/compare.js";
import { type BatchCase, runBatch } from "./pbt/support/lean-batch.js";
import { oracleUnknownExposures, oracleVerdict } from "./pbt/support/oracle.js";

// spec proofgate-coverage-expansion, Step 3: a guest (unauthenticated) role of a Cognito identity pool is public. The extractor
// rows check how the exposure is read; the model rows check the rule against the independent oracle and Lean (one launch).
// CognitoのIDプールのゲストロールは、インターネット上の誰でも資格情報を得られます。抽出器とルールを確かめます。

type Json = Record<string, unknown>;
const cognitoTrust = {
  Statement: [
    {
      Effect: "Allow",
      Principal: { Federated: "cognito-identity.amazonaws.com" },
      Action: "sts:AssumeRoleWithWebIdentity",
      Condition: { StringEquals: { "cognito-identity.amazonaws.com:aud": "pool" } },
    },
  ],
};
const role = (resource: string, extra: Json = {}): Json => ({
  Type: "AWS::IAM::Role",
  Properties: {
    AssumeRolePolicyDocument: cognitoTrust,
    Policies: [
      {
        PolicyName: "p",
        PolicyDocument: {
          Statement: [{ Effect: "Allow", Action: "s3:GetObject", Resource: resource }],
        },
      },
    ],
    ...extra,
  },
});
const getAtt = (id: string) => ({ "Fn::GetAtt": [id, "Arn"] });
const pool = (allow: unknown): Json => ({
  Type: "AWS::Cognito::IdentityPool",
  Properties: { AllowUnauthenticatedIdentities: allow },
});
const attach = (roles: unknown, poolId: unknown = { Ref: "Pool" }): Json => ({
  Type: "AWS::Cognito::IdentityPoolRoleAttachment",
  Properties: { IdentityPoolId: poolId, Roles: roles },
});
const BUCKET_OBJECTS = "arn:aws:s3:::protected-bucket/*";
const exposuresOf = (resources: Record<string, Json>) => {
  const result = extractStack({
    Resources: { Guest: role(BUCKET_OBJECTS, { RoleName: "guest-role" }), ...resources },
  });
  expect(result.unsupported).toEqual([]);
  return result.model?.exposures;
};

describe("Cognito guest roles: what the extractor reads", () => {
  it("reads an attachment of a pool that allows guests (the CDK form)", () => {
    expect(
      exposuresOf({ Pool: pool(true), Attach: attach({ unauthenticated: getAtt("Guest") }) }),
    ).toEqual([
      {
        logicalId: "Attach",
        kind: "cognito-guest-role",
        poolLogicalId: "Pool",
        roleLogicalId: "Guest",
        sourcePath: "Resources.Attach.Properties.Roles.unauthenticated",
      },
    ]);
  });
  it("reads the role from a literal ARN of the name of the role", () => {
    const [entry] =
      exposuresOf({
        Pool: pool(true),
        Attach: attach({ unauthenticated: "arn:aws:iam::123456789012:role/guest-role" }),
      }) ?? [];
    expect(entry?.roleLogicalId).toBe("Guest");
  });
  it("reads the string 'true' as allowing guests", () => {
    expect(
      exposuresOf({ Pool: pool("true"), Attach: attach({ unauthenticated: getAtt("Guest") }) }),
    ).toHaveLength(1);
  });
  it("leaves out a pool that does not allow guests (false and 'false')", () => {
    for (const allow of [false, "false"]) {
      expect(
        exposuresOf({ Pool: pool(allow), Attach: attach({ unauthenticated: getAtt("Guest") }) }),
        String(allow),
      ).toBeUndefined();
    }
  });
  it("reads a pool that cannot be read as allowing guests (more findings, never fewer)", () => {
    for (const allow of [{ Ref: "AllowParameter" }, { "Fn::If": ["C", true, false] }, undefined]) {
      expect(
        exposuresOf({ Pool: pool(allow), Attach: attach({ unauthenticated: getAtt("Guest") }) }),
        JSON.stringify(allow),
      ).toHaveLength(1);
    }
  });
  it("reads an attachment of a pool outside the template as allowing guests", () => {
    const [entry] =
      exposuresOf({
        Attach: attach({ unauthenticated: getAtt("Guest") }, { Ref: "PoolIdParameter" }),
      }) ?? [];
    expect(entry?.poolLogicalId).toBeUndefined();
    expect(entry?.roleLogicalId).toBe("Guest");
  });
  it("does not read the authenticated role (it needs a sign-in)", () => {
    expect(
      exposuresOf({ Pool: pool(true), Attach: attach({ authenticated: getAtt("Guest") }) }),
    ).toBeUndefined();
  });
  it("leaves out an attachment without Roles", () => {
    expect(
      exposuresOf({
        Pool: pool(true),
        Attach: {
          Type: "AWS::Cognito::IdentityPoolRoleAttachment",
          Properties: { IdentityPoolId: { Ref: "Pool" } },
        },
      }),
    ).toBeUndefined();
  });
  for (const [name, value] of [
    ["a parameter", { Ref: "RoleArnParameter" }],
    ["an import", { "Fn::ImportValue": "guest" }],
    ["a role outside the template", "arn:aws:iam::123456789012:role/other-role"],
    ["Fn::If", { "Fn::If": ["C", getAtt("Guest"), getAtt("Guest")] }],
  ] as const) {
    it(`marks the role unknown for ${name}`, () => {
      const [entry] =
        exposuresOf({ Pool: pool(true), Attach: attach({ unauthenticated: value }) }) ?? [];
      expect(entry?.roleUnknown).toBe(true);
      expect(entry?.roleLogicalId).toBeUndefined();
    });
  }
  it("marks the role unknown when Roles itself cannot be read", () => {
    const [entry] =
      exposuresOf({ Pool: pool(true), Attach: attach({ Ref: "RolesParameter" }) }) ?? [];
    expect(entry?.roleUnknown).toBe(true);
  });
  it("does not accept a template with a guest role as an empty model (no IAM resource at all)", () => {
    // Before Step 3 a template without any AWS::IAM:: resource was accepted as an empty model, so a guest role that is a
    // parameter was never looked at. A public exposure now keeps the template out of that branch.
    const result = extractStack({
      Resources: {
        Pool: pool(true),
        Attach: attach({ unauthenticated: { Ref: "GuestRoleArn" } }),
      },
    });
    expect(result.model).toBeUndefined();
    expect(result.unsupported.map((u) => u.reason)).toContain(
      "No IAM roles were found; refusing a vacuous proof",
    );
  });
  it("still accepts a template with a pool that does not allow guests and no IAM resource", () => {
    const result = extractStack({
      Resources: {
        Pool: pool(false),
        Attach: attach({ unauthenticated: { Ref: "GuestRoleArn" } }),
      },
    });
    expect(result.unsupported).toEqual([]);
    expect(result.model).toEqual({ version: "1", roles: [] });
  });
  it("still accepts a template with a pool and no attachment", () => {
    const result = extractStack({ Resources: { Pool: pool(true) } });
    expect(result.unsupported).toEqual([]);
    expect(result.model).toEqual({ version: "1", roles: [] });
  });
  it("adds no field to a model without Cognito resources", () => {
    const result = extractStack({ Resources: { Guest: role(BUCKET_OBJECTS) } });
    expect(result.model).not.toHaveProperty("exposures");
  });
});

// ----------------------------------------------------------------------------------------------------------------
const BUCKET = "arn:aws:s3:::protected-bucket";
const config: ProofGateConfig = { protectedBucketArns: [BUCKET] };
const reader = (id: string, resource: string): RoleModel => ({
  logicalId: id,
  roleName: `${id.toLowerCase()}-role`,
  trustServices: [],
  statements: [
    {
      effect: "Allow",
      actions: ["s3:GetObject"],
      resources: [resource],
      sourcePath: `Resources.${id}.Properties.Policies[0].PolicyDocument.Statement[0]`,
    },
  ],
});
const guest = (extra: Partial<ExposureModel> = {}): ExposureModel => ({
  logicalId: "Attach",
  kind: "cognito-guest-role",
  poolLogicalId: "Pool",
  roleLogicalId: "Guest",
  sourcePath: "Resources.Attach.Properties.Roles.unauthenticated",
  ...extra,
});
const model = (roles: RoleModel[], exposures: ExposureModel[]): StackModel => ({
  version: "1",
  roles,
  exposures,
});
type Row = readonly [
  name: string,
  model: StackModel,
  config: ProofGateConfig,
  expected: "unsafe" | "safe",
];
const row = (
  name: string,
  m: StackModel,
  expected: "unsafe" | "safe",
  cfg: ProofGateConfig = config,
): Row => [name, m, cfg, expected];
const rows: Row[] = [
  row(
    "a guest role that reads the bucket",
    model([reader("Guest", `${BUCKET}/*`)], [guest()]),
    "unsafe",
  ),
  row(
    "a guest role on one object",
    model([reader("Guest", `${BUCKET}/a.txt`)], [guest()]),
    "unsafe",
  ),
  row(
    "a guest role on a prefix",
    model([reader("Guest", `${BUCKET}/public/*`)], [guest()]),
    "unsafe",
  ),
  row(
    "a guest role on every bucket",
    model([reader("Guest", "arn:aws:s3:::*")], [guest()]),
    "unsafe",
  ),
  row(
    "a guest role on another bucket only",
    model([reader("Guest", "arn:aws:s3:::other/*")], [guest()]),
    "safe",
  ),
  row(
    "a guest role on the bucket itself (no objects)",
    model([reader("Guest", BUCKET)], [guest()]),
    "safe",
  ),
  row("no exposure", model([reader("Guest", `${BUCKET}/*`)], []), "safe"),
  row(
    "an exposure of another role",
    model(
      [reader("Guest", `${BUCKET}/*`), reader("Other", "arn:aws:s3:::other/*")],
      [guest({ roleLogicalId: "Other" })],
    ),
    "safe",
  ),
  row(
    "a guest role of a pool outside the template",
    model([reader("Guest", `${BUCKET}/*`)], [guest({ poolLogicalId: undefined })]),
    "unsafe",
  ),
  row(
    "the role is in allowedPassRoleTargets",
    model([reader("Guest", `${BUCKET}/*`)], [guest()]),
    "safe",
    { ...config, allowedPassRoleTargets: ["Guest"] },
  ),
  row(
    "two exposures, one reaches the bucket",
    model(
      [reader("Guest", `${BUCKET}/*`), reader("Other", "arn:aws:s3:::other/*")],
      [guest({ logicalId: "A", roleLogicalId: "Other" }), guest({ logicalId: "B" })],
    ),
    "unsafe",
  ),
  row(
    "two protected buckets, the role reaches one",
    model([reader("Guest", `${BUCKET}/*`)], [guest()]),
    "unsafe",
    { protectedBucketArns: [BUCKET, "arn:aws:s3:::second"] },
  ),
];

describe("public exposure (PG-IAM-006)", () => {
  for (const [name, m, cfg, expected] of rows) {
    it(`${name}: ${expected}`, () => {
      expect(oracleVerdict(m, cfg), "oracle").toBe(expected);
      expect(tsVerdict(evaluate(m, cfg)), "evaluate").toBe(expected);
    });
  }
  it("reports one finding per exposure and bucket, with the rule ID PG-IAM-006", () => {
    const two = { protectedBucketArns: [BUCKET, "arn:aws:s3:::second"] };
    const violations = evaluate(model([reader("Guest", "arn:aws:s3:::*")], [guest()]), two);
    expect(
      violations.map((v) => [
        v.ruleId,
        v.principalLogicalId,
        v.targetRoleLogicalId,
        v.protectedBucketArn,
      ]),
    ).toEqual([
      ["PG-IAM-006", "Attach", "Guest", BUCKET],
      ["PG-IAM-006", "Attach", "Guest", "arn:aws:s3:::second"],
    ]);
    const [first] = violations;
    expect(first?.explanation).toContain("anyone on the internet");
    expect(first?.explanation).toContain("Guest");
    expect(first?.explanation).toContain(BUCKET);
    expect(first?.explanation).toContain("Pool");
    expect(first?.sourcePaths).toEqual([
      "Resources.Attach.Properties.Roles.unauthenticated",
      "Resources.Guest.Properties.Policies[0].PolicyDocument.Statement[0]",
    ]);
  });
  it("leaves the other rules as they were", () => {
    expect(evaluate(model([reader("Guest", `${BUCKET}/*`)], []), config)).toEqual([]);
  });
  it("rejects (PG-IAM-003) an exposure whose role cannot be identified", () => {
    const m = model(
      [reader("Guest", `${BUCKET}/*`)],
      [guest({ roleLogicalId: undefined, roleUnknown: true })],
    );
    expect(unknownRoleFindings(m, config)).toHaveLength(1);
    expect(oracleUnknownExposures(m)).toHaveLength(1);
    expect(unknownRoleFindings(m, config)[0]?.sourcePath).toBe(
      "Resources.Attach.Properties.Roles.unauthenticated",
    );
  });
  it("does not reject a model without an unidentified role", () => {
    expect(unknownRoleFindings(model([reader("Guest", `${BUCKET}/*`)], [guest()]), config)).toEqual(
      [],
    );
  });
  it("generates a row with the shape public-role in the third Lean list", () => {
    const lean = generateLean(model([reader("Guest", `${BUCKET}/*`)], [guest()]), config);
    expect(lean).toContain('shape := "public-role"');
    expect(lean).toContain(
      "theorem generatedPolicyWriteVerdict : ProofGate.safePolicyWrite generatedPolicyWrite = false",
    );
  });
  it("agrees with Lean on every row, in one launch", () => {
    const batch: BatchCase[] = rows.map(([, m, cfg], id) => ({
      id,
      model: m,
      config: cfg,
      ts: tsVerdict(evaluate(m, cfg)),
    }));
    const result = runBatch(batch, generateLean, {
      leanDirectory: join(process.cwd(), "packages/cdk-plugin/lean"),
    });
    expect(result.failed.size).toBe(0);
    for (const b of batch) expect(result.verdicts.get(b.id), String(b.id)).toBe(b.ts);
    for (const [index, [name, , , expected]] of rows.entries()) {
      expect(result.verdicts.get(index), name).toBe(expected);
    }
  }, 120_000);
});
