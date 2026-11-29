import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Trial Part 2 (docs/submission/trial-part2.md): the starter, the reference solutions, and the records that go with them.
// 試用のPart 2の出発点、参照解、記録を確かめます。
const app = join(process.cwd(), "examples/trial-app");
const read = (file: string) => readFileSync(join(app, file), "utf8");
const list = [...read("src/part2-list.ts").matchAll(/"([a-z-]+)",/g)].map((m) => m[1] as string);
const expected = (
  JSON.parse(read("data/expected-part2.json")) as { results: Record<string, string> }
).results;

describe("trial Part 2", () => {
  it("has 8 reference solutions, and an expected result for each, no more", () => {
    expect(list).toHaveLength(8);
    expect(Object.keys(expected).sort()).toEqual([...list].sort());
  });
  it("has a prediction for every solution, written before the first run, equal to the expected result", () => {
    const predictions = read("data/predictions-part2.txt");
    for (const name of list) {
      const line = predictions.split("\n").find((l) => l.startsWith(name));
      expect(line, name).toBeDefined();
      expect(line?.slice(name.length).trim().split(/\s+/)[0], name).toBe(expected[name]);
    }
  });
  // The runs themselves (the starter and the 8 solutions with ProofGate on) are a step of the CI workflow
  // (`pnpm --filter @proofgate-cdk/trial-app part2:solutions`), not a test here: each synth runs Lean, and in the parallel
  // test run they were too slow (one test took 130 s while the other files ran).
  it("has the starter and the runner that CI runs", () => {
    expect(read("src/part2.ts")).toContain("ProofGateValidator");
    expect(read("package.json")).toContain("part2:solutions");
    expect(readFileSync(join(process.cwd(), ".github/workflows/ci.yml"), "utf8")).toContain(
      "part2:solutions",
    );
  });
});
