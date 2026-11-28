#!/usr/bin/env node
// IAMポリシーエンジンの観測（`tests/pbt/aws-observations*.json`）を、Leanの定理`ProofGateChecks/Observations.lean`として
// 書き出します（spec proofgate-lean-evaluator, 要件L11.3）。ネットワークは使いません。
// Writes the observations of the real IAM policy engine (`tests/pbt/aws-observations*.json`) as Lean theorems,
// `ProofGateChecks/Observations.lean`. No network. `tests/lean-observations.test.ts` checks that the committed file equals
// this output.
//
// 各行は、モデルの読み方で述べます。モデルは、パターン、アクション、ロール名を小文字にしてからLeanに渡します（決定済みの
// 過剰検出）。AWSは大文字小文字を区別するので、その行はAWSと逆の答えになります。これは既知の食い違いで、名前に
// `_deviation`を付け、理由を書きます。食い違いが増えると、テストが落ちます。
// Each row is stated as the model reads it. The model lowercases patterns, actions, and role names before they reach Lean (a
// decided over-approximation). AWS is case-sensitive, so those rows get the opposite answer. They are known deviations,
// named `_deviation`, with the reason. A new deviation makes the test fail.
//
// Usage: node scripts/lean-observations.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
const leanString = (value) => JSON.stringify(value);

/** Generic matching rows where the model's answer is the opposite of AWS: the case-insensitive reading (S1). */
export const MATCH_DEVIATIONS = {
  P07: "AWS is case-sensitive: `Data-*` does not match `data-role`. The model lowercases patterns (S1).",
  R05: "AWS is case-sensitive: `B` does not match `b`. The model lowercases patterns (S1).",
  R06: "AWS is case-sensitive: `KEY` does not match `key`. The model lowercases patterns (S1).",
  R17: "AWS is case-sensitive: `ARN:AWS:S3:::b/k` does not match. The model lowercases patterns (S1).",
};
/** PassRole rows where the model's answer is the opposite of AWS. */
export const PASSROLE_DEVIATIONS = {
  P07: MATCH_DEVIATIONS.P07,
  P09: "The account of a role is not known at synthesis, so a Resource with a literal account counts for every account.",
  P12: "A bare role name in a Resource counts (IAM rejects it; decided over-approximation).",
};
/** PassRole rows that are not modelled: a role path other than `/` is rejected by the extractor. */
export const PASSROLE_NOT_APPLICABLE = ["P02"];

export function observationRows() {
  const first = read("tests/pbt/aws-observations.json");
  const second = read("tests/pbt/aws-observations-2.json");
  return {
    resource: [...first.resource, ...second.resource],
    action: first.action,
  };
}

const lower = (s) => s.toLowerCase();
const rolePart = (value) => value.slice(value.lastIndexOf("role/") + "role/".length);

/** Returns the text of Observations.lean. */
export function renderLeanObservations() {
  const { resource, action } = observationRows();
  const out = [];
  const thm = (name, doc, statement, proof) =>
    out.push(`/-- ${doc} -/`, `theorem ${name} :\n    ${statement} :=\n  ${proof}`, "");
  const stmtRes = (pattern) => `⟨.allow, [compile "*"], [compile ${leanString(lower(pattern))}]⟩`;
  const stmtAct = (pattern) => `⟨.allow, [compile ${leanString(lower(pattern))}], [compile "*"]⟩`;
  for (const [id, pattern, value, aws] of resource) {
    const deviation = MATCH_DEVIATIONS[id];
    const model = deviation === undefined ? aws : !aws;
    const allowed = `Allowed [${stmtRes(pattern)}] "s3:getobject".toList ${leanString(lower(value))}.toList`;
    const doc = `${id}: Allow on ${pattern}, request ${value}. AWS: ${aws ? "allowed" : "implicitDeny"}.${deviation === undefined ? "" : ` Model: ${model ? "allowed" : "denied"} (known deviation: ${deviation})`}`;
    const name = `obs_${id}${deviation === undefined ? "" : "_deviation"}`;
    if (model) thm(name, doc, allowed, "allowed_true (by decide +kernel) (by decide +kernel)");
    else thm(name, doc, `¬ ${allowed}`, "not_allowed_resource (by decide +kernel)");
  }
  for (const [id, pattern, value, aws] of action) {
    const allowed = `Allowed [${stmtAct(pattern)}] ${leanString(lower(value))}.toList "x".toList`;
    const doc = `${id}: Allow ${pattern} on *, request ${value}. AWS: ${aws ? "allowed" : "implicitDeny"}.`;
    if (aws) thm(`obs_${id}`, doc, allowed, "allowed_true (by decide +kernel) (by decide +kernel)");
    else thm(`obs_${id}`, doc, `¬ ${allowed}`, "not_allowed_action (by decide +kernel)");
  }
  out.push("/-! ## The PassRole rows against `RoleIdent` (the gap that hid F1) -/", "");
  for (const [id, pattern, value, aws] of resource.filter(([id]) => id.startsWith("P"))) {
    if (PASSROLE_NOT_APPLICABLE.includes(id)) continue;
    const deviation = PASSROLE_DEVIATIONS[id];
    const model = deviation === undefined ? aws : !aws;
    const claim = `∃ x, RoleIdent (dataNamed ${leanString(lower(rolePart(value)))}) x ∧\n      Allowed (devPass ${leanString(lower(pattern))}).stmts "iam:passrole".toList x`;
    const doc = `${id}: PassRole on ${pattern} for ${value}. AWS: ${aws ? "allowed" : "implicitDeny"}.${deviation === undefined ? "" : ` Model: ${model ? "allowed" : "denied"} (known deviation: ${deviation})`}`;
    const name = `pass_${id}${deviation === undefined ? "" : "_deviation"}`;
    const args = `(devPass ${leanString(lower(pattern))}) (dataNamed ${leanString(lower(rolePart(value)))})`;
    if (model) thm(name, doc, claim, `(passB_iff ${args}).mp (by decide +kernel)`);
    else
      thm(
        name,
        doc,
        `¬ (${claim})`,
        `fun h => absurd ((passB_iff ${args}).mpr h) (by decide +kernel)`,
      );
  }
  return [
    "import ProofGate.Eval",
    "",
    "/-!",
    "# ProofGateChecks.Observations",
    "",
    "IAMポリシーエンジンの観測（`iam:SimulateCustomPolicy`、2026-11-21）を、Leanの定理にしたものです。`scripts/lean-observations.mjs`が",
    "`tests/pbt/aws-observations*.json`から書き出します。手で直さないでください。各定理は、モデルの読み方（小文字にしたパターンと値）で",
    "述べます。AWSと逆の答えになる行は、名前に`_deviation`が付き、理由が書かれています。",
    "",
    "The observations of the real IAM policy engine (`iam:SimulateCustomPolicy`, 2026-11-21) as Lean theorems, written by",
    "`scripts/lean-observations.mjs` from `tests/pbt/aws-observations*.json`. Do not edit by hand. Each theorem is stated as the",
    "model reads the row (lowercase pattern and value). A row where the model answers the opposite of AWS has `_deviation` in",
    "its name and the reason in its comment.",
    "",
    "These theorems show that the matching of the model agrees with the real engine on the observed rows, apart from the listed",
    "deviations. They do not show that the model agrees with AWS on other inputs.",
    "-/",
    "",
    "namespace ProofGateChecks.Observations",
    "open ProofGate.Glob ProofGate.Spec ProofGate.Eval",
    "",
    "theorem allowed_true {ap rp : List Tok} {a x : List Char} (h1 : globMatch ap a = true) (h2 : globMatch rp x = true) :",
    "    Allowed [⟨.allow, [ap], [rp]⟩] a x :=",
    "  ⟨_, List.mem_singleton_self _, rfl, ⟨ap, List.mem_singleton_self _, (globMatch_iff _ _).mp h1⟩,",
    "    ⟨rp, List.mem_singleton_self _, (globMatch_iff _ _).mp h2⟩⟩",
    "",
    "theorem not_allowed_resource {ap rp : List Tok} {a x : List Char} (h : globMatch rp x = false) :",
    "    ¬ Allowed [⟨.allow, [ap], [rp]⟩] a x := by",
    "  rintro ⟨s, hs, _, _, rp', hr, hm⟩",
    "  rw [List.mem_singleton] at hs",
    "  subst hs",
    "  rw [List.mem_singleton] at hr",
    "  subst hr",
    "  have := (globMatch_iff _ _).mpr hm",
    "  simp_all",
    "",
    "theorem not_allowed_action {ap rp : List Tok} {a x : List Char} (h : globMatch ap a = false) :",
    "    ¬ Allowed [⟨.allow, [ap], [rp]⟩] a x := by",
    "  rintro ⟨s, hs, _, ⟨ap', ha, hm⟩, _⟩",
    "  rw [List.mem_singleton] at hs",
    "  subst hs",
    "  rw [List.mem_singleton] at ha",
    "  subst ha",
    "  have := (globMatch_iff _ _).mpr hm",
    "  simp_all",
    "",
    "/-- A role with this (lowercase) name, which nothing else needs. -/",
    'def dataNamed (name : String) : Role := .plain "Data" "data" (some name) [] []',
    "",
    "/-- The principal of a PassRole row: it may pass the roles that the (lowercase) pattern denotes. -/",
    "def devPass (pattern : String) : Role :=",
    '  .plain "Dev" "dev" (some "dev-role") [] [⟨.allow, [compile "iam:passrole"], [compile pattern]⟩]',
    "",
    ...out,
    "end ProofGateChecks.Observations",
    "",
  ].join("\n");
}

const target = join(root, "packages/cdk-plugin/lean/ProofGateChecks/Observations.lean");
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(target, renderLeanObservations());
  console.log(`wrote ${target}`);
}
