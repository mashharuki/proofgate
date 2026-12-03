import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";
import { describe, expect, it } from "vitest";

// spec proofgate-coverage-expansion, Step 4: the validator must not skip a template whose model has no role but has a public
// bucket policy statement. A first run of RS-106 (a public GetObject policy, no IAM role in the stack) was accepted because the
// validator continued past every model without roles (the empty-model rule of spec proofgate-brushup, Requirement 3).
// ロールがなくても、公開されたバケットポリシーのStatementがあるモデルは、検査します。

const leanDirectory = join(process.cwd(), "packages/cdk-plugin/lean");
const PROTECTED = "arn:aws:s3:::protected-bucket";
const bucket = { Type: "AWS::S3::Bucket", Properties: { BucketName: "protected-bucket" } };
const policy = (statements: unknown[]) => ({
  Type: "AWS::S3::BucketPolicy",
  Properties: { Bucket: { Ref: "Data" }, PolicyDocument: { Statement: statements } },
});
const getObject = (extra: Record<string, unknown> = {}) => ({
  Effect: "Allow",
  Principal: "*",
  Action: "s3:GetObject",
  Resource: `${PROTECTED}/*`,
  ...extra,
});

function validate(resources: Record<string, unknown>, protectedBucketArns = [PROTECTED]) {
  const directory = mkdtempSync(join(tmpdir(), "proofgate-bucket-policy-"));
  try {
    const path = join(directory, "a.template.json");
    writeFileSync(path, JSON.stringify({ Resources: resources }));
    return new ProofGateValidator({ protectedBucketArns, leanDirectory }).validate({
      templatePaths: [path],
    } as Parameters<ProofGateValidator["validate"]>[0]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("validator: a public bucket policy without any IAM role", () => {
  it("reports PG-IAM-006 for a public GetObject policy on the protected bucket", () => {
    const report = validate({ Data: bucket, Policy: policy([getObject()]) });
    expect(report.success).toBe(false);
    expect(report.violations.map((v) => v.ruleName)).toEqual(["PG-IAM-006"]);
    expect(report.violations[0]?.description).toContain("anyone");
    expect(report.violations[0]?.fix).toContain("Principal");
    expect(report.violations[0]?.violatingResources[0]?.resourceLogicalId).toBe("Policy");
    expect(report.violations[0]?.violatingResources[0]?.locations).toEqual([
      "Resources.Policy.Properties.PolicyDocument.Statement[0]",
    ]);
  });
  it("runs the Lean certificate for it", () => {
    const report = validate({ Data: bucket, Policy: policy([getObject()]) });
    expect(report.metadata?.["proofgate.lean.method"]).toContain("kernel");
  });
  it("rejects with PG-IAM-003 a conditional public statement that reaches the bucket", () => {
    const report = validate({
      Data: bucket,
      Policy: policy([getObject({ Condition: { StringLike: { "aws:Referer": ["http://x/*"] } } })]),
    });
    expect(report.success).toBe(false);
    expect(report.violations.map((v) => v.ruleName)).toEqual(["PG-IAM-003"]);
    expect(report.violations[0]?.description).toContain("Condition");
  });
  it("accepts a conditional public statement on another bucket", () => {
    const report = validate({
      Data: bucket,
      Policy: policy([
        {
          Effect: "Allow",
          Principal: "*",
          Action: "s3:ListBucket",
          Resource: "arn:aws:s3:::other",
          Condition: { StringEquals: { "aws:SourceVpce": "vpce-1" } },
        },
      ]),
    });
    expect(report).toMatchObject({ success: true, violations: [] });
  });
  it("accepts a Deny with Principal * (the secure-transport Deny of enforceSSL)", () => {
    const report = validate({
      Data: bucket,
      Policy: policy([
        {
          Effect: "Deny",
          Principal: "*",
          Action: "s3:*",
          Resource: [PROTECTED, `${PROTECTED}/*`],
          Condition: { Bool: { "aws:SecureTransport": "false" } },
        },
      ]),
    });
    expect(report).toMatchObject({ success: true, violations: [] });
  });
  it("accepts a public statement when the protected bucket is another one", () => {
    const report = validate({ Data: bucket, Policy: policy([getObject()]) }, [
      "arn:aws:s3:::second",
    ]);
    expect(report).toMatchObject({ success: true, violations: [] });
  });
});
