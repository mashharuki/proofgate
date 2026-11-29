import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";
import { describe, expect, it } from "vitest";

// A finding "Action and Resource must be literal strings or arrays of strings" now says which of the two is the problem and
// which function is not read (found by the scale evaluation of 2026-11-29: the text ended with "Action must be literal." for a
// Resource that could not be read). The detail is added to the hint, after the unchanged reason; the verdict does not change.
type Json = Record<string, unknown>;
const role = (statement: Json, extra: Json = {}) => ({
  Resources: {
    ...extra,
    R: {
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
              Statement: [
                {
                  Effect: "Allow",
                  Action: "s3:GetObject",
                  Resource: "arn:aws:s3:::b/*",
                  ...statement,
                },
              ],
            },
          },
        ],
      },
    },
  },
});
function describe003(template: unknown): { description: string; fix: string } {
  const directory = mkdtempSync(join(tmpdir(), "proofgate-detail-test-"));
  try {
    const templatePath = join(directory, "template.json");
    writeFileSync(templatePath, JSON.stringify(template));
    const validator = new ProofGateValidator({ protectedBucketArns: ["arn:aws:s3:::protected"] });
    const report = validator.validate({ templatePaths: [templatePath] } as Parameters<
      ProofGateValidator["validate"]
    >[0]);
    const found = report.violations.find((v) => v.description.includes("must be literal strings"));
    expect(found).toBeDefined();
    return { description: found?.description ?? "", fix: found?.fix ?? "" };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
const REASON =
  "Unsupported IAM syntax: Action and Resource must be literal strings or arrays of strings";

describe("the detail of an unreadable Action or Resource", () => {
  it("names the function in a Resource that is not read", () => {
    const { description, fix } = describe003(
      role({ Resource: { "Fn::ImportValue": "other-stack-bucket" } }),
    );
    expect(description.startsWith(`${REASON}. Hint: `)).toBe(true);
    expect(description).toContain(
      "In this statement, Resource uses Fn::ImportValue, which is not read.",
    );
    expect(fix).toContain("In this statement, Resource uses Fn::ImportValue, which is not read.");
    expect(fix).not.toContain("..");
  });
  it("finds the function inside a Join, in a list of Resources", () => {
    const { description } = describe003(
      role({
        Resource: [
          "arn:aws:s3:::b/*",
          { "Fn::Join": ["", ["arn:aws:s3:::", { "Fn::If": ["C", "x", "y"] }]] },
        ],
      }),
    );
    expect(description).toContain("Resource uses Fn::If, which is not read.");
  });
  it("names the variable-map form of Fn::Sub", () => {
    const { description } = describe003(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: CloudFormation Fn::Sub variable text
      role({ Resource: { "Fn::Sub": ["arn:aws:s3:::b/${V}", { V: "x" }] } }),
    );
    expect(description).toContain("Resource uses Fn::Sub with a variable map, which is not read.");
  });
  it("names a Ref that is not a resource of the template (a parameter)", () => {
    const { description } = describe003(
      role({ Resource: { "Fn::Join": ["", ["arn:aws:s3:::", { Ref: "BucketParam" }, "/*"]] } }),
    );
    expect(description).toContain(
      "Resource uses Ref BucketParam, which is not a resource of this template (a parameter, for example).",
    );
  });
  it("says that the Action is the problem when the Action is not a literal", () => {
    const { description } = describe003(
      role({ Action: { "Fn::Join": ["", ["s3:", "GetObject"]] } }),
    );
    expect(description).toContain("In this statement, Action is not a literal string.");
    expect(description).not.toContain("Resource uses");
  });
  it("keeps the reason, the verdict, and the old text of the hint", () => {
    const { description } = describe003(role({ Resource: { "Fn::ImportValue": "x" } }));
    expect(description).toContain("ProofGate reads a Resource written as a literal, Fn::Join");
    expect(description.split(". Hint: ")[0]).toBe(REASON);
  });
});
