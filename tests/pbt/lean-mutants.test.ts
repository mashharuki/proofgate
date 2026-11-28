/**
 * Leanの評価器の変異体（spec proofgate-lean-evaluator, 要件L5.2）。
 *
 * 評価器`findings`の部品を1つずつ壊した版を、同じバッチの中でLeanに定義させ（定理のない写し。本物の`Eval.lean`は変えません）、
 * 生成した各Caseで、TypeScriptの一覧と比べます。壊した版は、どれも少なくとも1つのCaseで一覧が食い違わなければなりません。
 * 食い違わないなら、生成したCaseの集合が、その欠陥を検出できていません。対照として、本物の`findings`は、全Caseで一致します。
 *
 * Mutants of the Lean evaluator. Broken copies of `findings` (definitions without theorems; the real `Eval.lean` is untouched)
 * are defined in the same batch and compared with the TypeScript list on every generated Case. Each must differ on at least
 * one Case, or the Case set cannot detect that defect. The real `findings` is the control and must agree on every Case.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evaluate, generateLean, leanExpectedFindings } from "@proofgate-cdk/core";
import { beforeAll, describe, expect, it } from "vitest";
import { selectLeanCases } from "./support/agreement.js";
import { tsVerdict } from "./support/compare.js";
import { DEFAULT_SEED } from "./support/config.js";
import { type BatchCase, buildBatchSource } from "./support/lean-batch.js";
import { type Case, generateCases } from "./support/model-gen.js";

const leanDirectory = join(process.cwd(), "packages/cdk-plugin/lean");

/** Each mutant differs from the real evaluator in one place. */
const MUTANTS: readonly (readonly [name: string, description: string])[] = [
  ["dropTrust", "ignore whether the target trusts the launched service"],
  ["dropExemption", "ignore allowedPassRoleTargets"],
  ["questionAsStar", "read `?` in a pattern as `*`"],
  ["bucketAsObject", "count an object action on the bucket ARN itself as access"],
  ["selfPath", "allow the principal to be the target"],
];

// Each element is one line (the batch builder counts lines to attribute errors to Cases).
const PRELUDE = [
  "namespace ProofGate.Mut",
  "open ProofGate.Spec ProofGate.Glob ProofGate.Eval",
  "def pathWith (m : Model) (p t : Role) (b : String) (trust exempt self obj : Bool) : Bool :=",
  "  (self || t.id != p.id) && (exempt || !(m.exempt.contains t.id)) && passB p t &&",
  "    (if trust then !(launchEntries p).isEmpty else launchB p t) &&",
  "    (reachesB t b || (obj && Tables.objectActions.any fun a => allowedB t.reach a.toList (lits b.toList)))",
  "def listWith (m : Model) (trust exempt self obj : Bool) : List (String × String × String) :=",
  "  m.roles.flatMap fun p => m.roles.flatMap fun t => m.buckets.filterMap fun b =>",
  "    if pathWith m p t b trust exempt self obj then some (p.id, t.id, b) else none",
  "def starOf : Tok → Tok | .one => .star | k => k",
  "def starStmt (s : Stmt) : Stmt := { s with actions := s.actions.map (·.map starOf), resources := s.resources.map (·.map starOf) }",
  "def starRole (r : Role) : Role := { r with stmts := r.stmts.map starStmt, reach := r.reach.map starStmt }",
  'def render (l : List (String × String × String)) : String := ";".intercalate (l.map fun (p, t, b) => s!"{p}|{t}|{b}")',
  "end ProofGate.Mut",
];

/** One line per variant, on the model `generatedModel` of one Case. `real` is the control. */
const variants = (id: number): string[] => {
  const line = (name: string, list: string) =>
    `#eval s!"PGMUT ${name} ${id} {ProofGate.Mut.render (${list})}"`;
  return [
    line("real", "findings generatedModel"),
    line("dropTrust", "ProofGate.Mut.listWith generatedModel true false false false"),
    line("dropExemption", "ProofGate.Mut.listWith generatedModel false true false false"),
    line(
      "questionAsStar",
      "findings { generatedModel with roles := generatedModel.roles.map ProofGate.Mut.starRole }",
    ),
    line("bucketAsObject", "ProofGate.Mut.listWith generatedModel false false false true"),
    line("selfPath", "ProofGate.Mut.listWith generatedModel false false true false"),
  ];
};

/** Runs Lean once on the source and returns its output. A failure of Lean is an error here, never a result. */
function runLean(source: string): string {
  const directory = mkdtempSync(join(tmpdir(), "proofgate-mut-"));
  const file = join(directory, "Mutants.lean");
  try {
    writeFileSync(file, source, "utf8");
    const result = spawnSync("lake", ["env", "lean", file], {
      cwd: leanDirectory,
      encoding: "utf8",
      timeout: 600_000,
      maxBuffer: 256 * 1024 * 1024,
    });
    const output = `${result.stdout}\n${result.stderr}`;
    if (result.error !== undefined || result.signal !== null || result.status !== 0) {
      throw new Error(`Lean did not check the batch: ${output.slice(-800)}`);
    }
    return output;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/**
 * 手で書いたCaseです。生成したCaseには、`?`が1文字より多くには一致しないことで安全になるものがなく、`?`を`*`と読む変異体を
 * 検出できないため、1件足します。PassRoleのResource`role/data-r?`は、`data-role`に一致しません（`?`は1文字だけ）。
 * A hand-written Case. No generated Case is safe only because `?` matches exactly one character, so the mutant that reads `?`
 * as `*` would go unseen. The PassRole Resource `role/data-r?` does not match `data-role`.
 */
const QUESTION_PROBE: Case = {
  id: 1_000_000,
  category: "boundary",
  label: "safe",
  tags: [],
  witness: { paths: [], roles: [] },
  forms: ["probe:question-one-char"],
  config: { protectedBucketArns: ["arn:aws:s3:::protected"] },
  model: {
    version: "1",
    roles: [
      {
        logicalId: "Dev",
        trustServices: ["ec2.amazonaws.com"],
        statements: [
          {
            effect: "Allow",
            actions: ["iam:PassRole"],
            resources: ["arn:aws:iam::*:role/data-r?"],
            sourcePath: "pass",
          },
          {
            effect: "Allow",
            actions: ["lambda:CreateFunction"],
            resources: ["*"],
            sourcePath: "launch",
          },
        ],
      },
      {
        logicalId: "Data",
        roleName: "data-role",
        trustServices: ["lambda.amazonaws.com"],
        statements: [
          {
            effect: "Allow",
            actions: ["s3:GetObject"],
            resources: ["arn:aws:s3:::protected/*"],
            sourcePath: "s3",
          },
        ],
      },
    ],
  },
};

describe("Lean evaluator: mutants (one launch)", () => {
  const cases = [...selectLeanCases(generateCases(DEFAULT_SEED, 2000), 600), QUESTION_PROBE];
  const expected = new Map(
    cases.map((c) => [
      c.id,
      leanExpectedFindings(c.model, c.config)
        .map(([p, t, b]) => `${p}|${t}|${b}`)
        .join(";"),
    ]),
  );
  /** The number of Cases on which each variant's list differs from the TypeScript list. */
  const differing = new Map<string, number>();
  const seen = new Map<string, number>();

  beforeAll(() => {
    const batch: BatchCase[] = cases.map((c) => ({
      id: c.id,
      model: c.model,
      config: c.config,
      ts: tsVerdict(evaluate(c.model, c.config)),
    }));
    const built = buildBatchSource(batch, generateLean, { prelude: PRELUDE, perCase: variants });
    for (const match of runLean(built.source).matchAll(/^"?PGMUT (\w+) (\d+) (.*?)"?$/gm)) {
      const [, name = "", id = "", list = ""] = match;
      seen.set(name, (seen.get(name) ?? 0) + 1);
      if (expected.get(Number(id)) !== list) differing.set(name, (differing.get(name) ?? 0) + 1);
    }
  }, 600_000);

  it("reads every variant on every Case", () => {
    for (const name of ["real", ...MUTANTS.map(([n]) => n)]) {
      expect(seen.get(name), name).toBe(cases.length);
    }
  });
  it("agrees with TypeScript on every Case for the real evaluator (control)", () => {
    expect(differing.get("real") ?? 0).toBe(0);
  });
  for (const [name, description] of MUTANTS) {
    it(`catches the mutant that does this: ${description}`, () => {
      expect(differing.get(name) ?? 0, name).toBeGreaterThan(0);
    });
  }
});
