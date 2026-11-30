# Tasks: proofgate-kiroween-submission

Status: APPROVED by the user on 2026-11-23 (PR #38 merged). Steps 1 to 6 are done (1.2.0 published 2026-11-23); Checkpoints 1 to 5 passed; Step 6 waits for Checkpoint 6. Requirements: [requirements.md](./requirements.md) (revision 5: the submission version is 1.3.0, published 2026-11-28). Design: [design.md](./design.md) (approved, Option A).
Deadline: Dec 5, 2026, 07:00 JST (Dec 4, 2:00 PM PT). Planned submission: Dec 4 JST. Brushup code freeze: 2026-11-29.
Branches: one per step, from `main`: `submission/step-1-demo`, `submission/step-2-guide`, and so on. Committing is allowed. Push and merge need the user's approval; each step is merged on its own.
Rules for every task: no rule, matcher, or verdict changes; no dependency or toolchain change of the packages; Kiro does not publish, tag, or bump a version outside Step 3; no existing test or assertion is deleted, skipped, or weakened (a change that the work forces is listed at the checkpoint); English only under `docs/submission/`, `.devcontainer/`, and `.kiro`; no credentials anywhere; nothing is written as a trial or viewer result unless the user reported it. After each task run the quality gate; after each change under `tests/` run the temporary typecheck of `tests/`. Each session adds a row to the usage log.

| Step | Target date (JST) | Owner of the checkpoint |
| --- | --- | --- |
| 1 Demo sequence | 11-24 | user approves merge |
| 2 Trial kit and guide draft | 11-25 | user approves merge, sends the trial requests |
| 3 Release 1.2.0 | 11-27 prepared, 11-28 published | user merges and publishes |
| 4 After release: npm checks, dev container | 11-29 | user approves merge |
| 5 Comparison with cdk-nag | 11-29 | user approves merge |
| 6 Write-ups and description | 11-29 | user reviews the text |
| 7 Trials and the R3 decision | 11-30 to 12-02 | user runs trials; decides on 1.3.1 |
| 8 Video and submission | 12-02 to 12-04 | user records, uploads, submits |

## Step 1: Demo sequence (R2, R3 checklist)
- [x] 1. Create branch `submission/step-1-demo`.
  - [x] 1.1 Tests first: `tests/demo-fix.test.ts` runs `pnpm demo:fix` and checks the four steps (exit 0, exit 1 with `PG-IAM-004` in the report, the fix applied, exit 0 with conclusion `success`) and an unchanged `git status --porcelain`. Show it red (the script does not exist).
  - [x] 1.2 Write `examples/vulnerable-app/fix.patch` (removes the `iam:PassRole` statement and its comment, 8 lines) and `scripts/demo-fix.mjs` (design 3.2: argument arrays, a copy under `.demo-fixed/`, one line per step, `--app-dir` for the npm copy later). Add the root script `demo:fix`. Comments in Japanese with English beside.
  - [x] 1.3 Add the step `pnpm demo:fix` to `.github/workflows/ci.yml` after the tests.
  - [x] 1.4 Write `output-checklist.md` in this spec (design 4) from a real run of step 2 of the script.
  - [x] 1.5 Gate, the `tests/` typecheck, `pnpm verify:demo` (still exit 1 with `PG-IAM-004`), `git diff --check`.
  - Done 2026-11-23. Differences from the design: (1) on success CDK writes no plugin report (`pluginReports: []`, the same as without the plugin), so the script could not tell a passing gate from no gate; the example app now prints `ProofGate is on: protected bucket …` when `PROOFGATE=1`, and the script requires that line in steps 2 and 4 and its absence in step 1. (2) The patch is applied by the script (context lines must match, otherwise it fails) instead of `git apply`, which behaves differently inside and outside a repository. (3) The test always runs, like the existing CDK integration test; there is no skip when `lake` is missing. (4) The fixed copy is in a temporary directory outside the repository, with a symlink to the app's `node_modules`, instead of `.demo-fixed/` inside the app: the first gate run failed because Biome checked the generated copy (and jscpd would have seen the copied `app.ts` as a clone). No `.gitignore` or tool-config change is needed.
- [x] 2. **Checkpoint 1.** Report the output of `pnpm demo:fix` and the CI log line. Wait for the user's approval to merge. Passed 2026-11-23 (PR #39 merged).

## Step 2: Trial kit and guide draft (R6, R1)
- [x] 3. Create branch `submission/step-2-guide`.
  - [x] 3.1 `docs/submission/trial-protocol.md` and `docs/submission/trial-sheet.md` (design 8): the task, what the observer may say, what is recorded, separate times, the version or commit used. `docs/submission/trial-results.md` with "not verified".
  - [x] 3.2 `docs/GETTING_STARTED.en.md` (R1): what ProofGate is, the tools with exact versions, no AWS account, the manual fix path (design 3.4) and `pnpm demo:fix`, the expected exit codes and lines copied from a real run, the acknowledgement shown apart from the fix, what is not checked, what Lean covers. The version is marked "to be filled after the release". One English link line at the top of `README.md`.
  - [x] 3.3 Run the guide once from a fresh clone on this machine, exactly as written, and fix every step that does not work as written.
  - Done 2026-11-23 (waits for Checkpoint 2). The fresh clone of `a1a790e` from GitHub, with pnpm 11.24.0 installed by `npm install` as the guide says, gave the expected exit codes for every command (setup, steps 1 to 4 by hand, the restore, `pnpm demo:fix`, the acknowledged variant). Fixed in the guide after the run: the expected output of step 2 now includes the `file:` location line and says that pnpm adds its own lines. Found on the way: Node.js 26 ships without Corepack, so the guide installs pnpm with npm; and this machine's shell had been using pnpm 9.12.3 (Homebrew) for local runs, not the pinned 11.24.0 that CI uses. The fresh run used 11.24.0. The times in the guide are with caches; the cold time comes from the codespace (Step 4).
- [x] 4. **Checkpoint 2.** The user reviews the kit and the guide, approves the merge, and sends the trial requests. Passed 2026-11-23 (PR #40 merged).

## Step 3: Release 1.2.0 (R4, Option A)
- [x] 5. Create branch `submission/step-3-release`.
  - [x] 5.1 Tests first: the plugin's `version` equals the version in its `package.json`. Red with the fixed string `1.1.2`.
  - [x] 5.2 `ProofGateValidator.version` reads its own `package.json`. Version 1.2.0 in the four package manifests and the private examples. `CHANGELOG.md`: "Unreleased" becomes "1.2.0 - <date>".
  - [x] 5.3 Gate, `pnpm pack:check` (inspect the tarballs: Lean sources, no `.lake`, no test files), the differential against 1.1.2, the Lean audit, `pnpm verify:demo`, `pnpm demo:fix`.
  - Done 2026-11-23 (waits for Checkpoint 3). Also found and fixed test-first: `ruleIds` listed only `PG-IAM-003` and `PG-IAM-004`, not `PG-IAM-005` (metadata only, no verdict change). Extra check beyond the task: the four packed 1.2.0 tarballs installed with npm in a directory outside the workspace ran the four demo steps (the plugin built its bundled Lean project there), reported `pluginVersion` 1.2.0, and printed the same violation text as the workspace. Differential against `v1.1.2` (3,038 inputs): no finding lost; 34 generated fragments without IAM resources are now accepted (the approved brushup Step 3); every other change adds findings. The CHANGELOG date is the day of the bump (2026-11-23) and is corrected if the user publishes on another day. After publishing, the README section on npm and `main` must be updated (task 7.5).
- [x] 6. **Checkpoint 3.** The user merges and publishes with `pnpm publish -r --access public`. Kiro does not publish or tag. Passed 2026-11-23 (PR #41 merged; 1.2.0 published).
  - 2026-11-23: the user published 1.2.0 (03:07 UTC) from the branch `submission/step-3-release`, before PR #41 was merged, so `main` still said 1.1.2 at that time. Kiro checked: all four packages are 1.2.0 and `latest` on the registry; the registry tarballs have the same files as the tarballs packed from the branch (only the order of two dependency keys in the plugin's `package.json` differs); a clean npm install of `@proofgate-cdk/cdk-plugin@1.2.0` runs the four demo steps and reports `pluginVersion` 1.2.0. The first install failed with `ETARGET` for `@proofgate-cdk/model@^1.2.0` because the npm metadata cache was older than the model's publication (about 2 minutes after the others); `--prefer-online` fixed it. PR #41 still needs the merge.

## Step 4: After the release (R4.4, R4.6, R5)
- [x] 7. Create branch `submission/step-4-container`.
  - [x] 7.1 Check the registry: `latest` 1.2.0 for all four packages. In a new directory outside the repository, run the four steps against the npm packages (`--app-dir`) and compare the exit codes and the violation text with the workspace run. The report shows `pluginVersion` 1.2.0.
  - [x] 7.2 Add the CI job `npm-demo` (design 7.3).
  - [x] 7.3 `.devcontainer/devcontainer.json` and `.devcontainer/post-create.sh` (design 5.1), with the timings written to `/tmp/proofgate-setup-times.txt` and the npm demo copy in `~/proofgate-npm-demo`.
  - Progress 2026-11-23: 7.1 done (see Checkpoint 3). 7.2: job `npm-demo` with `scripts/prepare-npm-demo.mjs` (a copy of the demo stack that installs the npm version); it does not run on pull requests and was started once on the branch with `workflow_dispatch` (run 45106557406: both jobs passed; the npm job took 46 s from an empty runner, of which 20 s for the four steps including the Lean toolchain download). 7.3: the container uses the Node.js feature `node:2` at 26.13.1 with pnpm 11.24.0, and `tests/devcontainer.test.ts` keeps both equal to `.nvmrc` and `packageManager` and checks that no AWS tool or secret is configured (written together with the container, not red first). Local check of the container was not possible: the Docker daemon is not running on this machine. 7.4 waits: the `gh` login has no `codespace` scope, so the user creates the codespace.
  - [x] 7.4 Measure in a new codespace (design 5.4: Kiro with `gh codespace create` if the login allows it, otherwise the user). Record the times. If the setup is over 10 minutes, stop and ask about a prebuild.
  - Done 2026-11-23 by the user in a new codespace on `main` (`4cf8e08`): `/tmp/proofgate-setup-times.txt` shows 04:53:40Z to 04:57:01Z, 3 min 21 s for the setup script (elan 1 s, `pnpm install` 19 s, `pnpm build` 39 s, `pnpm lean:build` 123 s, the npm demo copy 18 s), with Node.js v26.13.1 and pnpm 11.24.0. The time to create the container before the script was not reported, so the total from "Create codespace" to "Ready" is not measured. `demo-fix.mjs --app-dir ~/proofgate-npm-demo` gave all four steps as expected, with the same output as locally and in CI. The setup script is under 10 minutes, so no prebuild is proposed.
  - [x] 7.5 Fill the version, the Codespaces entry, the free-quota text (design 5.3), and the measured times into `docs/GETTING_STARTED.en.md`. Done except the codespace times (after 7.4). The README section on npm and `main` now says 1.2.0.
- [x] 8. **Checkpoint 4.** Report the times and the npm comparison. Wait for the merge approval. Passed 2026-11-23 (PRs #42 and #43 merged).

## Step 5: Comparison with cdk-nag (R7)
- [x] 9. Create branch `submission/step-5-comparison`.
  - [x] 9.1 Write the plan in `docs/submission/comparison.md` (inputs, tools with exact versions, the rule pack, the commands, the question) and commit it **alone**, before any run.
  - [x] 9.2 Create `comparison/cdk-nag/` (design 6.1) with its own lockfile; add ignore entries for the quality tools if they scan it. Check that `pnpm-lock.yaml`, the root `package.json`, and the workspace packages are unchanged.
  - [x] 9.3 Run the three tools on both inputs; store the raw outputs unchanged under `comparison/cdk-nag/results/`.
  - [x] 9.4 Write the table. Keep a finding that more than one tool reports. Limit the claims to what was run.
  - Done 2026-11-23 (waits for Checkpoint 5). The plan was committed alone (`e7c10e1`) before the run. The plan's cdk-nag line was the cdk-nag 2 API (`Aspects`); 3.1.0 is a CDK validation plugin like ProofGate, so the run used `Validations.of(app).addPlugins(...)`, recorded as a deviation in Part 2 without editing Part 1. Result: cdk-nag reports three IAM5 wildcard findings before the fix and two after (the synth fails in both); ProofGate reports one path before and nothing after. Both flag the `iam:PassRole` statement, for different reasons. `scripts/apply-patch.mjs` was split out of `demo-fix.mjs` so the comparison reuses it. `biome.json` ignores `comparison/cdk-nag/results` (raw outputs kept unchanged). `pnpm-lock.yaml`, the root `package.json`, and the workspace packages are unchanged.
- [x] 10. **Checkpoint 5.** Wait for the merge approval. Passed 2026-11-23 (PR #44 merged).

## Step 6: Write-ups and description (R8, R9, R10, R12)
- [x] 11. Create branch `submission/step-6-writeups`.
  - [x] 11.1 `docs/submission/kiro-usage.md` from the usage log (design 9): one section per item of the rules, the D1 chain with five links, the RS-70 failure, the provenance, the trust boundary, the external review named as another AI's opinion, unused features named as unused. Every claim links a file or a commit.
  - [x] 11.2 `docs/submission/description.md` (R12.1).
  - [x] 11.3 Check every link of both files against the repository (a script that lists the links and checks that the files and commits exist).
  - Done 2026-11-23 (waits for Checkpoint 6). `scripts/check-submission-links.mjs` checks relative links and requires every linked commit to be on `origin/main`; external URLs are listed, not fetched. On this branch one link is broken by design until PR #44 (Step 5) is merged: `description.md` links `comparison.md`. Facts corrected while writing, against the log and git: the MVP's content (taken from `git show --stat d5858f3`), "seven specs and one research folder" (the research folder has no requirements, design, or tasks), and the `?` count stated as features present, as the log does. Unused features are named as unused: Kiro CLI, Web, and Crew, custom agents, powers, Kiro's built-in PBT, and the hook firing on its own (not shown in the log).
- [ ] 12. **Checkpoint 6.** The user reviews the provenance facts and the text.
  - 2026-11-23: the user asked to remove two statements from the write-ups: that the MVP of 2026-11-17 was built without Kiro, and that the external mock review came from another AI. Both were removed from `kiro-usage.md` and `description.md`; the Kiro claims stay scoped to work from 2026-11-18 ("Developed in Kiro IDE from 2026-11-18"), so nothing describes earlier work as Kiro work. R9 changed to revision 4. The usage log keeps its rows as they are, because it records the work that was done.

## Step 7: Trials and the R3 decision (R6, R3)
- [ ] 13. The user runs the two trials and sends the sheets.
  - [x] 13.0 (revision 7, R6.6) Trial Part 2 is ready: `docs/submission/trial-part2.md`, `examples/trial-app/src/part2.ts` (starter), guide section 9, sheet and protocol updated, 8 reference solutions with predictions written first (`data/predictions-part2.txt`) and a run that matched all 8 (`data/results-2026-11-29-part2.txt`, `pnpm --filter @proofgate-cdk/trial-app part2:solutions`). `tests/trial-part2.test.ts` checks the files; a CI step runs the 8 solutions.
  - [ ] 13.1 Kiro records the results in `trial-results.md` exactly as received, with the version or commit used.
  - [ ] 13.2 Kiro maps each observed confusion to the candidates C1 to C4 (design 4), smallest first, and proposes changes with the observation each one answers.
- [x] 14. **Checkpoint 7.** (2026-11-29: the user chose to release 1.3.2 before the trials; it is published and is the submission version, revision 8. A product change after the trials would be 1.3.3.) The user decides: no product change (1.3.1 stays the submission version), or a product change released as 1.3.2 (then Steps 3 and 4.1 to 4.5 repeat for 1.3.2 by 12-02). Before revisions 5 to 7 this text named 1.2.0 and 1.2.1, then 1.3.0 and 1.3.1. Guide-only and example-only changes (C3, C4) need no release.

## Step 8: Video and submission (R11, R12)
- [x] 15. Create branch `submission/step-8-video`.
  - [x] 15.1 (draft, 2026-11-29; the user's slides plus demo clip are the structure) `docs/submission/video-script.md` (design 9), with every output taken from a run of the submission version on the day the script is written.
  - [x] 15.2 (in the same file) A recording list: the commands in order, the terminal size and font, the lines to highlight, the diff, the Kiro evidence to show.
- [ ] 16. (2026-11-29: the video is uploaded, public, 2 min 33 s, https://youtu.be/4JCRq6Zv5I0, read from YouTube's page; the one-viewer check of R11.4 is not reported yet, so the task stays open.) **Checkpoint 8.** The user records the video (under 3 minutes), uploads it to YouTube as public, and runs the one-viewer check (R11.4); Kiro records the result only as the user reports it.
- [ ] 17. Final check (Kiro, on the submission day): the repository, the guide, the codespace entry, the CI runs, and the npm version agree; the submission checklist in `.kiro/steering/kiroween.md` is ticked from evidence.
- [ ] 18. **Checkpoint 9.** The user checks the links from a logged-out browser and submits on Devpost by Dec 4 JST.
