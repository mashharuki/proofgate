import { join } from "node:path";
import { evaluate, generateLean, unknownRoleFindings } from "@proofgate-cdk/core";
import { extractStack } from "@proofgate-cdk/extractor";
import type { ExposureModel, ProofGateConfig, StackModel } from "@proofgate-cdk/model";
import { describe, expect, it } from "vitest";
import { tsVerdict } from "./pbt/support/compare.js";
import { type BatchCase, runBatch } from "./pbt/support/lean-batch.js";
import { oracleUnknownExposures, oracleVerdict } from "./pbt/support/oracle.js";

// spec proofgate-coverage-expansion, Step 4: a bucket policy that allows everyone (`Principal: *`) is a public path to the
// bucket. The extractor rows check how a statement is read; the model rows check the rule against the independent oracle and
// Lean (one launch).
// `Principal: *`のAllowを持つバケットポリシーは、誰でも使える経路です。抽出器とルールを確かめます。

type Json = Record<string, unknown>;
const BUCKET = "arn:aws:s3:::protected-bucket";
const objects = { "Fn::Join": ["", ["arn:aws:s3:::", { Ref: "Data" }, "/*"]] };
const bucket = (name?: string): Json => ({
  Type: "AWS::S3::Bucket",
  ...(name === undefined ? {} : { Properties: { BucketName: name } }),
});
const policy = (statements: unknown[], extra: Json = {}): Json => ({
  Type: "AWS::S3::BucketPolicy",
  Properties: { Bucket: { Ref: "Data" }, PolicyDocument: { Statement: statements }, ...extra },
});
const allow = (extra: Json = {}): Json => ({
  Effect: "Allow",
  Principal: "*",
  Action: "s3:GetObject",
  Resource: objects,
  ...extra,
});
const extract = (resources: Record<string, Json>) =>
  extractStack({ Resources: { Data: bucket("protected-bucket"), ...resources } });
const exposures = (resources: Record<string, Json>) => {
  const result = extract(resources);
  expect(result.unsupported).toEqual([]);
  return result.model?.exposures;
};

describe("public bucket policies: what the extractor reads", () => {
  it("reads an Allow with Principal * and no Condition (the website form)", () => {
    expect(exposures({ Policy: policy([allow()]) })).toEqual([
      {
        logicalId: "Policy",
        kind: "s3-bucket-policy",
        statements: [
          {
            effect: "Allow",
            actions: ["s3:GetObject"],
            resources: ["arn:aws:s3:::protected-bucket/*"],
            sourcePath: "Resources.Policy.Properties.PolicyDocument.Statement[0]",
          },
        ],
        sourcePath: "Resources.Policy.Properties.PolicyDocument.Statement[0]",
      },
    ]);
  });
  it("reads Principal as {AWS: *}, {AWS: [*]}, and {AWS: [a role, *]}", () => {
    for (const principal of [
      { AWS: "*" },
      { AWS: ["*"] },
      { AWS: ["arn:aws:iam::123456789012:root", "*"] },
      { AWS: "*", Service: "cloudfront.amazonaws.com" },
    ]) {
      expect(
        exposures({ Policy: policy([allow({ Principal: principal })]) }),
        JSON.stringify(principal),
      ).toHaveLength(1);
    }
  });
  it("reads one exposure per public statement, with the index of the statement", () => {
    const found = exposures({
      Policy: policy([
        allow(),
        { Effect: "Deny", Principal: "*", Action: "s3:*", Resource: "*" },
        allow(),
      ]),
    });
    expect(found?.map((e) => e.sourcePath)).toEqual([
      "Resources.Policy.Properties.PolicyDocument.Statement[0]",
      "Resources.Policy.Properties.PolicyDocument.Statement[2]",
    ]);
  });
  it("ignores a Deny statement, even with Principal *", () => {
    expect(
      exposures({
        Policy: policy([
          {
            Effect: "Deny",
            Principal: "*",
            Action: "s3:*",
            Resource: objects,
            Condition: { Bool: { "aws:SecureTransport": "false" } },
          },
        ]),
      }),
    ).toBeUndefined();
  });
  for (const [name, principal] of [
    ["an account", { AWS: "arn:aws:iam::123456789012:root" }],
    ["an account id", { AWS: "123456789012" }],
    ["a role", { AWS: "arn:aws:iam::123456789012:role/reader" }],
    ["a service", { Service: "cloudfront.amazonaws.com" }],
    [
      "a canonical user",
      { CanonicalUser: "79a59df900b949e55d96a1e698fbacedfd6e09d98eacf8f8d5218e7cd47ef2be" },
    ],
    [
      "a principal of Fn::Join (an OAI)",
      { AWS: { "Fn::Join": ["", ["arn:aws:iam::cloudfront:user/x"]] } },
    ],
  ] as const) {
    it(`ignores an Allow whose principal is ${name}`, () => {
      expect(exposures({ Policy: policy([allow({ Principal: principal })]) })).toBeUndefined();
    });
  }
  it("keeps a statement with a Condition, flagged conditional", () => {
    const [entry] =
      exposures({
        Policy: policy([allow({ Condition: { StringLike: { "aws:Referer": ["http://x/*"] } } })]),
      }) ?? [];
    expect(entry?.conditional).toBe(true);
    expect(entry?.statements?.[0]?.resources).toEqual(["arn:aws:s3:::protected-bucket/*"]);
  });
  for (const [name, extra] of [
    [
      "a NotPrincipal",
      { Principal: undefined, NotPrincipal: { AWS: "arn:aws:iam::123456789012:root" } },
    ],
    [
      "a Principal that cannot be read (a parameter)",
      { Principal: { AWS: { Ref: "PrincipalParameter" } } },
    ],
    ["a missing Principal", { Principal: undefined }],
  ] as const) {
    it(`keeps a statement with ${name}, flagged conditional`, () => {
      const [entry] = exposures({ Policy: policy([allow(extra as Json)]) }) ?? [];
      expect(entry?.conditional).toBe(true);
    });
  }
  it("rejects NotAction and NotResource of a public Allow", () => {
    for (const key of ["NotAction", "NotResource"]) {
      const { Action, Resource, ...rest } = allow();
      void Action;
      void Resource;
      const statement =
        key === "NotAction"
          ? { ...rest, NotAction: "s3:DeleteObject", Resource: objects }
          : { ...rest, Action: "s3:GetObject", NotResource: objects };
      const result = extract({ Policy: policy([statement]) });
      expect(result.model, key).toBeUndefined();
      expect(result.unsupported.map((u) => u.reason).join(" "), key).toContain(key);
    }
  });
  it("rejects a public Allow whose Action or Resource cannot be read", () => {
    const result = extract({ Policy: policy([allow({ Resource: { Ref: "ResourceParameter" } })]) });
    expect(result.model).toBeUndefined();
    expect(result.unsupported).not.toEqual([]);
  });
  it("rejects a policy document that cannot be read", () => {
    const result = extract({
      Policy: {
        Type: "AWS::S3::BucketPolicy",
        Properties: { Bucket: { Ref: "Data" }, PolicyDocument: { Ref: "DocParameter" } },
      },
    });
    expect(result.model).toBeUndefined();
  });
  it("is not accepted as an empty model, and not refused for having no role (a bucket policy can be the only cause)", () => {
    const result = extract({ Policy: policy([allow()]) });
    expect(result.unsupported).toEqual([]);
    expect(result.model?.roles).toEqual([]);
    expect(result.model?.exposures).toHaveLength(1);
  });
  it("still accepts a template with a bucket and only a Deny policy as an empty model", () => {
    const result = extract({
      Policy: policy([{ Effect: "Deny", Principal: "*", Action: "s3:*", Resource: objects }]),
    });
    expect(result.unsupported).toEqual([]);
    expect(result.model).toEqual({ version: "1", roles: [] });
  });
  it("adds no field to a model without a bucket policy", () => {
    const result = extract({});
    expect(result.model).not.toHaveProperty("exposures");
  });
  it("reads a public statement next to roles without changing the roles", () => {
    const withRole = extract({
      Policy: policy([allow()]),
      Reader: {
        Type: "AWS::IAM::Role",
        Properties: {
          AssumeRolePolicyDocument: {
            Statement: [
              {
                Effect: "Allow",
                Principal: { Service: "lambda.amazonaws.com" },
                Action: "sts:AssumeRole",
              },
            ],
          },
          Policies: [
            {
              PolicyName: "p",
              PolicyDocument: {
                Statement: [{ Effect: "Allow", Action: "logs:PutLogEvents", Resource: "*" }],
              },
            },
          ],
        },
      },
    });
    expect(withRole.unsupported).toEqual([]);
    expect(withRole.model?.roles.map((r) => r.logicalId)).toEqual(["Reader"]);
    expect(withRole.model?.exposures).toHaveLength(1);
  });
});

// ----------------------------------------------------------------------------------------------------------------
const config: ProofGateConfig = { protectedBucketArns: [BUCKET] };
const statement = (
  actions: string[],
  resources: string[],
  i = 0,
): ExposureModel["statements"] extends readonly (infer S)[] | undefined ? S : never => ({
  effect: "Allow",
  actions,
  resources,
  sourcePath: `Resources.Policy.Properties.PolicyDocument.Statement[${i}]`,
});
const exposure = (
  actions: string[],
  resources: string[],
  extra: Partial<ExposureModel> = {},
): ExposureModel => ({
  logicalId: "Policy",
  kind: "s3-bucket-policy",
  statements: [statement(actions, resources)],
  sourcePath: "Resources.Policy.Properties.PolicyDocument.Statement[0]",
  ...extra,
});
const model = (...exposures: ExposureModel[]): StackModel => ({
  version: "1",
  roles: [],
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
  row("GetObject on the objects", model(exposure(["s3:GetObject"], [`${BUCKET}/*`])), "unsafe"),
  row("PutObject on the objects", model(exposure(["s3:PutObject"], [`${BUCKET}/*`])), "unsafe"),
  row("s3:* on the objects", model(exposure(["s3:*"], [`${BUCKET}/*`])), "unsafe"),
  row("* on *", model(exposure(["*"], ["*"])), "unsafe"),
  row("GetObject on a prefix", model(exposure(["s3:GetObject"], [`${BUCKET}/public/*`])), "unsafe"),
  row("GetObject on one object", model(exposure(["s3:GetObject"], [`${BUCKET}/a.txt`])), "unsafe"),
  row(
    "a bucket action that gives access (PutBucketPolicy on the bucket)",
    model(exposure(["s3:PutBucketPolicy"], [BUCKET])),
    "unsafe",
  ),
  row(
    "GetObject on another bucket",
    model(exposure(["s3:GetObject"], ["arn:aws:s3:::other/*"])),
    "safe",
  ),
  row("ListBucket on the bucket only", model(exposure(["s3:ListBucket"], [BUCKET])), "safe"),
  row(
    "GetBucketLocation on the bucket only",
    model(exposure(["s3:GetBucketLocation"], [BUCKET])),
    "safe",
  ),
  row(
    "GetObject on the bucket ARN only (no objects)",
    model(exposure(["s3:GetObject"], [BUCKET])),
    "safe",
  ),
  row(
    "a conditional statement is not a finding",
    model(exposure(["s3:GetObject"], [`${BUCKET}/*`], { conditional: true })),
    "safe",
  ),
  row("no exposure", model(), "safe"),
  row(
    "two statements, one reaches the bucket",
    model(
      exposure(["s3:GetObject"], ["arn:aws:s3:::other/*"], {
        sourcePath: "Resources.Policy.Properties.PolicyDocument.Statement[0]",
      }),
      exposure(["s3:GetObject"], [`${BUCKET}/*`], {
        sourcePath: "Resources.Policy.Properties.PolicyDocument.Statement[1]",
      }),
    ),
    "unsafe",
  ),
  row(
    "two protected buckets, the statement reaches one",
    model(exposure(["s3:GetObject"], [`${BUCKET}/*`])),
    "unsafe",
    { protectedBucketArns: [BUCKET, "arn:aws:s3:::second"] },
  ),
  row(
    "allowedPassRoleTargets does not exempt a bucket policy",
    model(exposure(["s3:GetObject"], [`${BUCKET}/*`])),
    "unsafe",
    { ...config, allowedPassRoleTargets: ["Policy"], allowedPolicyWriters: ["Policy"] },
  ),
];

describe("public bucket policy (PG-IAM-006)", () => {
  for (const [name, m, cfg, expected] of rows) {
    it(`${name}: ${expected}`, () => {
      expect(oracleVerdict(m, cfg), "oracle").toBe(expected);
      expect(tsVerdict(evaluate(m, cfg)), "evaluate").toBe(expected);
    });
  }
  it("reports one finding per statement and bucket, with the rule ID PG-IAM-006 and the statement path", () => {
    const two = { protectedBucketArns: [BUCKET, "arn:aws:s3:::second"] };
    const violations = evaluate(model(exposure(["s3:GetObject"], ["arn:aws:s3:::*/*"])), two);
    expect(violations.map((v) => [v.ruleId, v.principalLogicalId, v.protectedBucketArn])).toEqual([
      ["PG-IAM-006", "Policy", BUCKET],
      ["PG-IAM-006", "Policy", "arn:aws:s3:::second"],
    ]);
    const [first] = violations;
    expect(first?.explanation).toContain("anyone");
    expect(first?.explanation).toContain("Principal");
    expect(first?.explanation).toContain(BUCKET);
    expect(first?.explanation).toContain("s3:GetObject");
    expect(first?.sourcePaths).toEqual(["Resources.Policy.Properties.PolicyDocument.Statement[0]"]);
  });
  it("leaves the other rules as they were", () => {
    expect(evaluate(model(), config)).toEqual([]);
  });
  it("rejects (PG-IAM-003) a conditional statement that would reach a protected bucket", () => {
    const m = model(exposure(["s3:GetObject"], [`${BUCKET}/*`], { conditional: true }));
    expect(unknownRoleFindings(m, config)).toHaveLength(1);
    expect(oracleUnknownExposures(m, config)).toHaveLength(1);
    expect(unknownRoleFindings(m, config)[0]?.sourcePath).toBe(
      "Resources.Policy.Properties.PolicyDocument.Statement[0]",
    );
    expect(unknownRoleFindings(m, config)[0]?.reason).toContain("Condition");
  });
  it("does not reject a conditional statement that reaches no protected bucket", () => {
    const m = model(exposure(["s3:ListBucket"], ["arn:aws:s3:::other"], { conditional: true }));
    expect(unknownRoleFindings(m, config)).toEqual([]);
    expect(oracleUnknownExposures(m, config)).toEqual([]);
  });
  it("does not reject an unconditional statement as unknown", () => {
    expect(unknownRoleFindings(model(exposure(["s3:GetObject"], [`${BUCKET}/*`])), config)).toEqual(
      [],
    );
  });
  it("generates a row with the shape public-policy in the third Lean list", () => {
    const lean = generateLean(model(exposure(["s3:GetObject"], [`${BUCKET}/*`])), config);
    expect(lean).toContain('shape := "public-policy"');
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
