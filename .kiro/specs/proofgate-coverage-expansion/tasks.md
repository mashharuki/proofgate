# Tasks: proofgate-coverage-expansion

Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md). Evidence: [data-verification.md](./data-verification.md). Ledger: `docs/COVERAGE.md`.

Started 2026-11-30 at the user's request ("implement as far as possible", four days before the Kiroween deadline of Dec 4). Branch `coverage/step-1-role-bearing` from `main` at `e2ffb05`. Nothing is committed yet: `coverage/*` is not one of the branches on which `AGENTS.md` allows commits, so the commits wait for the user.

Rules: Fail Closed stays; changes only add findings or rejections; no existing test or assertion is deleted, skipped, or weakened; predictions before the rule code; quality gate after each task; temporary typecheck of `tests/` after each change of the oracle or the support files.

## Step 1: More role-bearing types (paths without iam:PassRole)

- [x] 1. Gap ledger `docs/COVERAGE.md` (Requirement 1).
- [x] 2. Evidence: `data-verification.md` (two read-only sub-agents with `web_fetch`, docs.aws.amazon.com only; answers reviewed). Twelve actions added; `glue:UpdateDevEndpoint` and the AgentCore browser actions not added (the pages do not settle the role).
- [x] 3. Patterns RS-85 to RS-95 (`examples/real-stacks/src/coverage-probe/`, runner option `--coverage`) and `data/coverage-probe-predictions.json`, written before the rule code. Baseline on the unchanged rule code: all eleven accepted, as predicted (`coverage-probe-baseline.json`). The first baseline run stopped with a harness error: the App Runner `ServiceName` `web` is shorter than CloudFormation allows (four characters); renamed to `web-app`.
- [x] 4. Model, extractor (`role-bearing.ts` with role sources and missing-role readings, `resources.ts` with instance profiles and launch templates), core (`RESOURCE_SHAPES` with name suffixes), and the action table. The resolver is unchanged for the new types (design 3).
- [x] 5. Oracle: its own ARN shapes for the eight kinds, written from the Service Authorization Reference formats. Model-level generator: a second stream (`STREAM_COVERAGE`) with the new kinds; the first stream is unchanged. Fixed rows in `tests/coverage-resources.test.ts` (extractor forms, poisons, ARN shapes against the oracle). One row was wrong in my first draft: a job-queue pattern with account `*` meets a Batch job definition because the revision is read as any run without a colon; the row now states that over-approximation.
- [x] 6. Results: RS-85 to RS-95 all match the predictions (`coverage-probe-results.json`). pathfinding.cloud 72 of 91 (60 before), exactly the twelve predicted (`observedAfterCoverage` in `results.json`, a new count test; the old count tests are kept). Every other Pattern set and the trial app give the latest recorded result; the hold-out RS-15 is accepted while its file records `PG-IAM-003`, caused by the managed-policy reading of 2026-11-21, not by this step.
- [x] 7. Docs: `docs/SUPPORTED_IAM.md`, `docs/ASSUMPTIONS.md`, `docs/REAL_STACKS.md` and the English file, `docs/COVERAGE.md`. Gate: `pnpm quality`, `pnpm typecheck`, `pnpm test` (899 tests), `pnpm pack:check` pass; `pnpm synth` passes; `pnpm verify:demo` exits 1 with `PG-IAM-004`.
- Changed assertion, listed for approval: `tests/aws-tables.test.ts` expects the table of implicit actions to be exactly five entries; the list now has seventeen (the five plus the twelve of this step). No assertion was removed.
- [ ] 8. **Checkpoint 1.** The user reviews Step 1, allows the commits (predictions first and alone, then the rest), and chooses the next rows of the ledger.

## Step 2: Credentials of IAM users (G-C2, `PG-IAM-005`)

Branch `coverage/step-2-credentials`, stacked on `coverage/step-1-role-bearing`. The user allowed commits on 2026-11-30 and said to go on; Step 1 was committed in three commits (predictions first).

- [x] 9. Evidence (`data-verification.md`, Step 2): `iam:CreateAccessKey`, `iam:CreateLoginProfile`, `iam:UpdateLoginProfile` take the resource type `user`. User and group policy actions are not added: a role is not a user, so it gains nothing from them.
- [x] 10. Predictions before the rule code (`credential-probe-predictions.json`: RS-96 to RS-98 and the benchmark, 78 of 91), committed alone. Table entries (data only) and the oracle committed separately before the evaluator.
- [x] 11. Tests first, shown red: nine failed (seven rows, the explanation test, the Lean agreement test). Then the evaluator: a fourth kind `credential-grant` on the existing `PolicyWritePath` rows. Lean is unchanged (`shape` is only a label). A second generator stream (`STREAM_CREDENTIALS`) with the credential actions and user ARNs; a temporary mutation of the evaluator (`canWrite: false`) made the new stream fail, then it was restored.
- [x] 12. Results: RS-96, RS-97 as predicted. **RS-98 differed from its prediction and the prediction was wrong**: a `*` of a pattern may stand for a colon and a user `Path` may hold a colon (IAM API Reference, CreateUser), so a user ARN matches `arn:aws:iam::*:role/ci-*` (the reason of RS-70). The ground truth was corrected to unsafe; the predictions file is not edited. RS-99 (fixed account and name) was added with its prediction committed first in `credential-probe-predictions-2.json`, and is accepted as predicted. The benchmark gives 78 of 91, exactly the six predicted. Other Pattern sets and the trial app (24 variants, 8 solutions): no change.
- [x] 13. Docs: `SUPPORTED_IAM.md`, `ASSUMPTIONS.md`, `REAL_STACKS.md` and the English file, `COVERAGE.md`.
- Changed assertion, listed for approval: `tests/aws-tables.test.ts` expects the policy-write table to hold exactly the four earlier entries; it now holds seven (three credential-grant entries added). No assertion was removed.
- [ ] 14. **Checkpoint 2.** The user reviews Step 2.

## Step 3: Public principals, first shape (G-D2a, `PG-IAM-006`)

Branch `coverage/step-3-public` from `main` at `06068e3`. The user asked on 2026-12-03 to go on with the rest of the ledger; G-D1 and G-A2 were declared out of scope the day before. Items that accept more templates (G-R1 to G-R4) wait for the user's approval.

- [x] 15. Requirement 4 (requirements.md), evidence (`data-verification.md`, Step 3: Cognito developer guide and the two CloudFormation pages), and predictions (`exposure-probe-predictions.json`: RS-100 to RS-105 and the benchmark, unchanged at 78) committed before the rule code. A new rule ID `PG-IAM-006` is proposed (a public principal is a class of its own in `direction-research.md`); it is renamed if the user prefers another.
- [x] 16. Types (`ExposureModel`, `RULE_ID_EXPOSURE`) and the oracle committed separately, then the tests first (21 red), then the extractor (`exposures.ts`), core (`exposureCandidates`, `exposureViolations`, `unknownRoleFindings`), the plugin (rule ID, fix text), and the real-stack classifier. Lean unchanged: the rows reuse the Boolean rows of `PolicyWritePath` with the label `public-role`.
- [x] 17. A second generated stream (`tests/pbt/exposure-generated.test.ts`, 600 Cases, oracle, evaluator, and Lean agree); a temporary mutation (ignore `allowedPassRoleTargets`) made it fail, then it was restored.
- [x] 18. Results: RS-100 to RS-105 as predicted. **RS-104 differed in the first run (accepted instead of `PG-IAM-003`) because of a gap of the implementation, not a wrong prediction**: a template with no `AWS::IAM::` resource at all returned the empty model of Requirement 3 of the brushup spec before the guest role was looked at. A template with a public exposure no longer takes that branch (fixed tests: a guest role without any role is rejected; a pool that does not allow guests, or a pool without attachment, is accepted as before). RS-79 of trial2 changed from a miss to `PG-IAM-006`. Every other Pattern set and the trial app (24 variants, 8 solutions): no change, except RS-15, which differs from its recorded value for the reason recorded at Step 1.
- [x] 19. Docs: `SUPPORTED_IAM.md`, `ASSUMPTIONS.md`, `REAL_STACKS.md` and the English file, `COVERAGE.md` (G-D2 split into G-D2a, done, and G-D2b, open).
- Changed assertions, listed for approval: `tests/plugin-metadata.test.ts` expects four rule IDs instead of three (an assertion made stricter, none removed); `examples/real-stacks/src/classify.ts` knows the results of `PG-IAM-006` and counts them as a detection (new rows, the old ones unchanged).
- A behavior change that rejects more: a template without any IAM resource but with an identity pool that allows guests and a role attachment used to be accepted as an empty model and is now rejected (`No IAM roles were found`). It only adds a rejection.
- [x] 20. **Checkpoint 3.** The user approved Step 3, the rule ID `PG-IAM-006`, and the merge on 2026-12-03 (the stricter assertion of `tests/plugin-metadata.test.ts` and the extended classifier too).

## Step 4: Public bucket policy of a protected bucket (G-D3a, `PG-IAM-006`)

Branch `coverage/step-4-bucket-policy` from `main` at `cf2e054`. The user approved the proposal on 2026-12-03 (report an unconditional `Principal: *` Allow; reject a conditional one that reaches a protected bucket) and asked for the CHANGELOG and README to be updated, without publishing to npm.

- [x] 21. Requirement 5, evidence (S3 and IAM user guides, the CloudFormation page), and predictions (`bucket-policy-probe-predictions.json`: RS-106 to RS-113) committed before the rule code. Types (`ExposureModel` kind `s3-bucket-policy`, `conditional`) and the oracle committed separately; tests first (26 red).
- [x] 22. Extractor (`bucket-policies.ts`; no role is needed), core (`policyAsRole`, `exposureCandidates`, conditional statements in `unknownRoleFindings`), plugin. A generated stream with bucket policy statements (`STREAM_POLICY`); a temporary mutation (do not reject a conditional statement) made it fail.
- [x] 23. **A gap of my implementation, found by the Patterns**: after the extractor change RS-106, RS-107, and RS-111 were still accepted, because the plugin continued past every model without roles (the empty-model rule of the brushup spec). Tests first (`tests/bucket-policy-plugin.test.ts`, three red), then the fix. The predictions were right. It is the same kind of gap as RS-104 of Step 3.
- [x] 24. Results: RS-106 to RS-113 as predicted; every other Pattern set and the trial app unchanged (RS-15 as before); the benchmark unchanged at 78.
- [x] 25. Docs: `SUPPORTED_IAM.md`, `ASSUMPTIONS.md`, `REAL_STACKS.md` and the English file, `COVERAGE.md` (G-D3 split into G-D3a, done, G-D3b, and G-D3c, which accepts more and needs approval), `PROOFS.md`. `CHANGELOG.md` has an `Unreleased` section and `README.md` and `README.ja.md` state what is in `main` and not on npm; the versions are not changed and nothing is published. `packages/cdk-plugin/README.md` is the npm page of 1.3.2 and is not changed.
- A behavior change that rejects more or evaluates more: a model without roles but with a public exposure is now checked; a stack with a public bucket policy statement is no longer accepted as an empty model or refused for having no role. No change accepts more.
- [ ] 26. **Checkpoint 4.** The user reviews Step 4.

## Candidates for Step 5 (from the ledger, not started)

- G-D1: a public function URL (`AuthType: NONE`) on a function whose role reaches the bucket. **Out of scope for now** (the user, 2026-12-01: it may be needed depending on requirements).
- G-A2: launch-template versions as a hidden `iam:PassRole`. **Out of scope for now** (the user, 2026-12-01).
- G-R1 to G-R4: accept more templates; need the user's approval.
