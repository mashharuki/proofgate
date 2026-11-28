import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";
import { generateLean } from "@proofgate-cdk/core";
import type { ProofGateConfig, StackModel, StatementModel } from "@proofgate-cdk/model";
import { describe, expect, it } from "vitest";

// Step 3 of the spec `proofgate-lean-evaluator`: the generated module holds the model, and Lean computes the PassRole
// findings (`findings`) and proves them equal to the TypeScript list. / 生成するモジュールはモデルを持ち、LeanがPassRoleの
// 指摘を計算して、TypeScriptの一覧と等しいことを証明します。
const lean = resolve("packages/cdk-plugin/lean");
const BUCKET = "arn:aws:s3:::proofgate-protected-data";
const config: ProofGateConfig = { protectedBucketArns: [BUCKET] };

const stmt = (actions: string[], resources: string[], effect: "Allow" | "Deny" = "Allow") =>
  ({
    effect,
    actions,
    resources,
    sourcePath: `Resources.X.${actions.join(",")}`,
  }) as StatementModel;
function stack(developer: StatementModel[], data?: StatementModel[]): StackModel {
  return {
    version: "1",
    roles: [
      {
        logicalId: "DeveloperRole",
        roleName: "developer",
        trustServices: ["ec2.amazonaws.com"],
        statements: developer,
      },
      {
        logicalId: "DataRole",
        roleName: "data-role",
        trustServices: ["lambda.amazonaws.com"],
        statements: data ?? [stmt(["s3:GetObject"], [`${BUCKET}/*`])],
      },
    ],
  };
}
const unsafe = stack([
  stmt(["iam:PassRole"], ["arn:aws:iam::*:role/data-role"]),
  stmt(["lambda:CreateFunction"], ["*"]),
]);
const safe = stack([stmt(["lambda:CreateFunction"], ["*"])]);

function runLean(source: string) {
  const directory = mkdtempSync(join(tmpdir(), "proofgate-cert-"));
  const file = join(directory, "Generated.lean");
  try {
    writeFileSync(file, source, "utf8");
    const result = spawnSync("lake", ["env", "lean", file], { cwd: lean, encoding: "utf8" });
    return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("generated module: the model, not the result", () => {
  it("holds the roles and statements, and no Boolean of the PassRole path", () => {
    const source = generateLean(unsafe, config);
    expect(source).toContain("def generatedModel : Model :=");
    expect(source).toContain('Role.plain "DeveloperRole" "developerrole" (some "developer")');
    expect(source).toContain('compile "arn:aws:iam::*:role/data-role"');
    expect(source).toContain('compile "iam:passrole"');
    expect(source).not.toContain("canPassRole");
    expect(source).not.toContain("generatedPaths");
    expect(source).not.toContain("ProofGate.safe generatedPaths");
  });
  it("proves that the model is well formed, by the kernel", () => {
    expect(generateLean(unsafe, config)).toContain(
      "theorem generatedModelWellFormed : WellFormed generatedModel := by\n  decide +kernel",
    );
  });
  it("states an unsafe stack as equal finding lists and as the rule itself", () => {
    const source = generateLean(unsafe, config);
    expect(source).toContain(
      "theorem generatedFindings : findings generatedModel = generatedExpected := by\n  decide +kernel",
    );
    expect(source).toContain(
      `def generatedExpected : List (String × String × String) := [("DeveloperRole", "DataRole", "${BUCKET}")]`,
    );
    expect(source).toContain("theorem generatedStackIsUnsafe : ∃ P ∈ generatedModel.roles");
    expect(source).not.toContain("native_decide");
  });
  it("states a safe stack as the rule not holding for any role", () => {
    const source = generateLean(safe, config);
    expect(source).toContain("def generatedExpected : List (String × String × String) := []");
    expect(source).toContain("theorem generatedStackIsSafe : ∀ P ∈ generatedModel.roles");
    expect(source).toContain("¬ EscalatesTo generatedModel P T b");
    expect(source).toContain("(safe_iff generatedModel).mp generatedFindings");
    expect(source).not.toContain("native_decide");
  });
  it("writes protected bucket ARNs in lowercase, once, without a trailing slash", () => {
    const source = generateLean(unsafe, {
      protectedBucketArns: ["ARN:aws:s3:::ProofGate-Protected-Data/", BUCKET],
    });
    expect(source).toContain(`[("DeveloperRole", "DataRole", "${BUCKET}")]`);
    expect(source).toContain(`], ["${BUCKET}"], []⟩`);
  });
  it("lists allowedPassRoleTargets as the exempt IDs, and then finds nothing", () => {
    const source = generateLean(unsafe, { ...config, allowedPassRoleTargets: ["DataRole"] });
    expect(source).toContain('["DataRole"]⟩');
    expect(source).toContain("generatedExpected : List (String × String × String) := []");
  });
  it("escapes quotes, backslashes, and control characters in strings", () => {
    const model = stack([stmt(["iam:PassRole"], ['arn:aws:iam::*:role/a"b\\c\n'])]);
    const source = generateLean(model, config);
    expect(source).toContain('compile "arn:aws:iam::*:role/a\\"b\\\\c\\n"');
  });
  it("refuses a string that cannot be written (a lone surrogate)", () => {
    const model = stack([stmt(["iam:PassRole"], ["arn:aws:iam::*:role/\ud800"])]);
    expect(() => generateLean(model, config)).toThrow(/cannot be written/);
  });
  it("reads an unnamed-resource name as `*` for bucket access only, when every protected ARN has a wildcard", () => {
    const model = stack(
      [stmt(["iam:PassRole"], ["arn:aws:iam::*:role/_generated_DataRole"])],
      [stmt(["s3:GetObject"], ["arn:aws:s3:::_generated_Data/*"])],
    );
    const source = generateLean(model, { protectedBucketArns: ["arn:aws:s3:::prot-*"] });
    // The PassRole Resource keeps its name; the reach list reads it as `*`.
    expect(source).toContain('compile "arn:aws:iam::*:role/_generated_datarole"');
    expect(source).toContain('compile "arn:aws:iam::*:role/*"');
    expect(source).toContain('compile "arn:aws:s3:::*/*"');
    // Without a wildcard in the protected ARN, no role carries a separate reach list.
    expect(generateLean(model, config)).toContain("Role.plain");
    expect(generateLean(model, config)).not.toContain('compile "arn:aws:s3:::*/*"');
  });
  it("refuses a mix of protected ARNs with and without a wildcard when a Resource would change", () => {
    const model = stack([stmt(["iam:PassRole"], ["arn:aws:iam::*:role/_generated_Other"])]);
    const mixed = { protectedBucketArns: ["arn:aws:s3:::prot-*", BUCKET] };
    expect(() => generateLean(model, mixed)).toThrow(/mixed/);
    expect(() =>
      generateLean(stack([stmt(["lambda:CreateFunction"], ["*"])]), mixed),
    ).not.toThrow();
  });
});

describe("generated module: checked by Lean", () => {
  it("checks an unsafe stack: exit 0, the finding, the unsafe marker, the kernel method", () => {
    const run = runLean(generateLean(unsafe, config));
    expect(run.output).not.toContain("error");
    expect(run.status).toBe(0);
    expect(run.output).toContain("PROOFGATE_UNSAFE");
    expect(run.output).toContain("PROOFGATE_METHOD kernel");
    expect(run.output).toContain(`PROOFGATE_FINDING\tDeveloperRole\tDataRole\t${BUCKET}`);
  }, 60_000);
  it("checks a safe stack: exit 0, no finding, the safe marker", () => {
    const run = runLean(generateLean(safe, config));
    expect(run.output).not.toContain("error");
    expect(run.status).toBe(0);
    expect(run.output).toContain("PROOFGATE_SAFE");
    expect(run.output).not.toContain("PROOFGATE_FINDING");
    expect(run.output).toContain("PROOFGATE_METHOD kernel");
  }, 60_000);
  it("fails the theorem when the TypeScript list is not Lean's list, and still prints Lean's list", () => {
    const source = generateLean(unsafe, config).replace(
      `[("DeveloperRole", "DataRole", "${BUCKET}")]`,
      "[]",
    );
    const run = runLean(source);
    expect(run.status).not.toBe(0);
    expect(run.output).toContain("findings generatedModel = generatedExpected");
    expect(run.output).toContain(`PROOFGATE_FINDING\tDeveloperRole\tDataRole\t${BUCKET}`);
  }, 60_000);
  it("fails the theorem when TypeScript lists a finding that Lean does not find", () => {
    const source = generateLean(safe, config).replace(
      "generatedExpected : List (String × String × String) := []",
      `generatedExpected : List (String × String × String) := [("DeveloperRole", "DataRole", "${BUCKET}")]`,
    );
    const run = runLean(source);
    expect(run.status).not.toBe(0);
    expect(run.output).toContain("PROOFGATE_SAFE");
  }, 60_000);
  it("reads the F1 Resources as a path (account part with a wildcard, no :role/)", () => {
    for (const resource of ["arn:aws:iam::123456789012:*", "arn:aws:iam::*:role*", "arn:*"]) {
      const model = stack([
        stmt(["iam:PassRole"], [resource]),
        stmt(["lambda:CreateFunction"], ["*"]),
      ]);
      const run = runLean(generateLean(model, config));
      expect(run.status, resource).toBe(0);
      expect(run.output, resource).toContain("PROOFGATE_FINDING\tDeveloperRole\tDataRole");
    }
  }, 120_000);
  it("checks `Action: *` with the kernel, in seconds", () => {
    const model = stack([stmt(["iam:PassRole"], ["*"]), stmt(["*"], ["*"])]);
    const started = Date.now();
    const run = runLean(generateLean(model, config));
    expect(run.status).toBe(0);
    expect(run.output).toContain("PROOFGATE_METHOD kernel");
    expect(Date.now() - started).toBeLessThan(30_000);
  }, 60_000);
  it("falls back to native_decide for a wildcard in a service prefix, and says so", () => {
    const model = stack([
      stmt(["iam:PassRole"], ["arn:aws:iam::*:role/data-role"]),
      stmt(["lambda*:create*"], ["*"]),
    ]);
    const source = generateLean(model, config);
    expect(source).toContain("native_decide");
    const run = runLean(source);
    expect(run.status).toBe(0);
    expect(run.output).toContain("PROOFGATE_METHOD native_decide");
    expect(run.output).toContain("PROOFGATE_FINDING\tDeveloperRole\tDataRole");
  }, 120_000);
  it("does not fall back for a Deny statement or for `*` and a literal prefix", () => {
    const model = stack([
      stmt(["iam:PassRole"], ["arn:aws:iam::*:role/data-role"]),
      stmt(["lambda*:create*"], ["*"], "Deny"),
      stmt(["lambda:Create*", "*"], ["*"]),
    ]);
    expect(generateLean(model, config)).not.toContain("native_decide");
  });
});

// A fake `lake` that prints a fixed output, to test how the plugin reads Lean's answer.
function withFakeLake(output: string, status: number, run: () => void): void {
  const directory = mkdtempSync(join(tmpdir(), "proofgate-fake-lake-"));
  const script = join(directory, "lake");
  const original = process.env.PATH;
  try {
    writeFileSync(
      script,
      `#!/bin/sh\nif [ "$1" = "build" ]; then exit 0; fi\ncat <<'EOF'\n${output}\nEOF\nexit ${status}\n`,
    );
    chmodSync(script, 0o755);
    process.env.PATH = `${directory}${delimiter}${original ?? ""}`;
    run();
  } finally {
    process.env.PATH = original;
    rmSync(directory, { recursive: true, force: true });
  }
}
function validate(model: StackModel, override: ProofGateConfig = config) {
  const directory = mkdtempSync(join(tmpdir(), "proofgate-cert-template-"));
  const templatePath = join(directory, "T.template.json");
  const template = {
    Resources: Object.fromEntries(
      model.roles.map((role) => [
        role.logicalId,
        {
          Type: "AWS::IAM::Role",
          Properties: {
            RoleName: role.roleName,
            AssumeRolePolicyDocument: {
              Statement: role.trustServices.map((service) => ({
                Effect: "Allow",
                Action: "sts:AssumeRole",
                Principal: { Service: service },
              })),
            },
            Policies: [
              {
                PolicyName: "p",
                PolicyDocument: {
                  Statement: role.statements.map((s) => ({
                    Effect: s.effect,
                    Action: s.actions,
                    Resource: s.resources,
                  })),
                },
              },
            ],
          },
        },
      ]),
    ),
  };
  writeFileSync(templatePath, JSON.stringify(template));
  try {
    const validator = new ProofGateValidator({ ...override, leanDirectory: lean });
    return (validator.validate as (c: unknown) => ReturnType<ProofGateValidator["validate"]>)({
      templatePaths: [templatePath],
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
const finding = `PROOFGATE_FINDING\tDeveloperRole\tDataRole\t${BUCKET}`;

describe("plugin: how it reads Lean's answer", () => {
  it("accepts a safe stack that Lean checked, and names the method in the report", () => {
    withFakeLake('PROOFGATE_METHOD kernel\n"PROOFGATE_SAFE"', 0, () => {
      const report = validate(safe);
      expect(report.success).toBe(true);
      expect(report.metadata?.["proofgate.lean.method"]).toContain("kernel");
    });
  });
  it("reports PG-IAM-004 for an unsafe stack whose list Lean proved equal", () => {
    withFakeLake(`PROOFGATE_METHOD kernel\n${finding}\n"PROOFGATE_UNSAFE"`, 0, () => {
      const report = validate(unsafe);
      expect(report.success).toBe(false);
      expect(report.violations.map((v) => v.ruleName)).toEqual(["PG-IAM-004"]);
    });
  });
  it("says native_decide in the report when Lean used it", () => {
    withFakeLake('PROOFGATE_METHOD native_decide\n"PROOFGATE_SAFE"', 0, () => {
      expect(validate(safe).metadata?.["proofgate.lean.method"]).toContain("native_decide");
    });
  });
  it("fails closed with both lists when a theorem fails and Lean's list differs", () => {
    withFakeLake(
      'PROOFGATE_METHOD kernel\n"PROOFGATE_SAFE"\nGenerated.lean:30:0: error: decide failed',
      1,
      () => {
        const report = validate(unsafe);
        expect(report.success).toBe(false);
        const [violation] = report.violations;
        expect(report.violations).toHaveLength(1);
        expect(violation?.ruleName).toBe("PG-IAM-003");
        expect(violation?.description).toContain("disagree");
        expect(violation?.description).toContain("TypeScript: DeveloperRole -> DataRole");
        expect(violation?.description).toContain("Lean: (none)");
      },
    );
  });
  it("fails closed when Lean says unsafe and TypeScript says safe", () => {
    withFakeLake(`PROOFGATE_METHOD kernel\n${finding}\n"PROOFGATE_UNSAFE"`, 1, () => {
      const report = validate(safe);
      expect(report.violations.map((v) => v.ruleName)).toEqual(["PG-IAM-003"]);
      expect(report.violations[0]?.description).toContain("Lean: DeveloperRole -> DataRole");
    });
  });
  it("fails closed when the exit status is not 0 although the lists are equal", () => {
    withFakeLake(`PROOFGATE_METHOD kernel\n${finding}\n"PROOFGATE_UNSAFE"`, 1, () => {
      const report = validate(unsafe);
      expect(report.violations.map((v) => v.ruleName)).toEqual(["PG-IAM-003"]);
      expect(report.violations[0]?.description).toContain("did not complete");
    });
  });
  it("fails closed when Lean printed no marker (failure to run, not a verdict)", () => {
    withFakeLake("Generated.lean:1:0: error: unknown package", 1, () => {
      const report = validate(unsafe);
      expect(report.violations.map((v) => v.ruleName)).toEqual(["PG-IAM-003"]);
      expect(report.violations[0]?.description).toContain("failed to execute");
    });
  });
  it("does not accept a marker without a method line", () => {
    withFakeLake('"PROOFGATE_SAFE"', 0, () => {
      expect(validate(safe).success).toBe(false);
    });
  });
  it("rejects with PG-IAM-003 a mix of protected ARNs with and without a wildcard and a `_generated_` Resource", () => {
    // The Lean model cannot be written for this combination (one `reach` list per role), so the plugin must not decide.
    // Lean never runs: the real lake is used, and the generator fails first.
    const model = stack([stmt(["iam:PassRole"], ["arn:aws:iam::*:role/_generated_Other"])]);
    const report = validate(model, { protectedBucketArns: ["arn:aws:s3:::prot-*", BUCKET] });
    expect(report.success).toBe(false);
    expect(report.violations.map((v) => v.ruleName)).toEqual(["PG-IAM-003"]);
    expect(report.violations[0]?.description).toContain("cannot write the Lean model");
    expect(report.violations[0]?.description).toContain("mixed");
  });
  it("still decides the same stack when the protected ARNs are all of one kind", () => {
    withFakeLake('PROOFGATE_METHOD kernel\n"PROOFGATE_SAFE"', 0, () => {
      const model = stack([stmt(["iam:PassRole"], ["arn:aws:iam::*:role/_generated_Other"])]);
      expect(validate(model, { protectedBucketArns: [BUCKET] }).success).toBe(true);
    });
  });
});
