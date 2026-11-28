import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error JavaScriptのスクリプトをテストから直接読み込みます（tests/は型検査の対象外）。
import * as script from "../scripts/lean-observations.mjs";

// spec proofgate-lean-evaluator, L11.3: the observations of the real IAM engine as Lean theorems. / IAMエンジンの観測をLeanの定理にしたもの。
const file = join(process.cwd(), "packages/cdk-plugin/lean/ProofGateChecks/Observations.lean");
const {
  MATCH_DEVIATIONS,
  PASSROLE_DEVIATIONS,
  PASSROLE_NOT_APPLICABLE,
  observationRows,
  renderLeanObservations,
} = script as {
  MATCH_DEVIATIONS: Record<string, string>;
  PASSROLE_DEVIATIONS: Record<string, string>;
  PASSROLE_NOT_APPLICABLE: string[];
  observationRows: () => unknown;
  renderLeanObservations: () => string;
};
const rows = observationRows() as { resource: unknown[][]; action: unknown[][] };

describe("Lean theorems of the IAM observations", () => {
  it("is the output of scripts/lean-observations.mjs (regenerate it after changing an observation file)", () => {
    expect(readFileSync(file, "utf8")).toBe(renderLeanObservations());
  });
  it("has a theorem for each of the 58 observations, and for 13 PassRole rows", () => {
    expect(rows.resource.length + rows.action.length).toBe(58);
    const text = readFileSync(file, "utf8");
    expect([...text.matchAll(/^theorem obs_/gm)]).toHaveLength(58);
    expect([...text.matchAll(/^theorem pass_/gm)]).toHaveLength(13);
  });
  it("lists the same case-insensitive deviations as the evaluator's observation test", () => {
    // tests/pbt/aws-observations.test.ts: EVALUATOR_DEVIATIONS.
    expect(Object.keys(MATCH_DEVIATIONS).sort()).toEqual(["P07", "R05", "R06", "R17"]);
  });
  it("names every deviation in a theorem, and no other theorem", () => {
    const text = readFileSync(file, "utf8");
    const named = [...text.matchAll(/^theorem (?:obs|pass)_(\w+?)_deviation/gm)].map((m) => m[1]);
    const expected = [...Object.keys(MATCH_DEVIATIONS), ...Object.keys(PASSROLE_DEVIATIONS)];
    expect(named.sort()).toEqual(expected.sort());
  });
  it("leaves out only the PassRole row with a role path, which the extractor rejects", () => {
    expect(PASSROLE_NOT_APPLICABLE).toEqual(["P02"]);
  });
});
