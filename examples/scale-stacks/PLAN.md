# scale-stacks: plan (step 1, before any ProofGate run)

Goal: measure ProofGate `main` (1.3.1, cdf8dee) on a realistic CDK app in three ways: what it says about a normal app, how it detects planted paths compared with AWS semantics, and how time behaves as the number of roles grows. Bad results are recorded as they are.

## What I read, and what I did not

Read: `README.md`, `docs/GETTING_STARTED.en.md`, `docs/SUPPORTED_IAM.md`, `docs/ASSUMPTIONS.md`, `package.json`, `pnpm-workspace.yaml`, the plugin registration lines of `examples/trial-app/src/app.ts` (lines 200-220), `examples/trial-app/package.json`, `cdk.json`, `tsconfig.json`, and `examples/safe-app/package.json`.

Side effects to disclose: a `grep -n proofgate examples/trial-app/src` printed two comment lines of `app.ts` (lines 148 and 189) that describe trial variants in general terms. No expected table was read. I also synthesized a 20-line probe (one Lambda with DynamoDB/SQS/S3 grants and an API Gateway) with plain CDK, no ProofGate, to see which intrinsics CDK writes (the probe is deleted). Not read: `packages/`, `tests/`, `examples/real-stacks/`, `examples/trial-app/data/`, `.kiro/specs/`.

## The app: a fictional order platform ("shop")

Three stacks in baseline, account `123456789012`, region `ap-northeast-1`, all written with L2 constructs and `grant*`:

| Stack          | Contents                                                                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ShopData`     | buckets `customer-data` (protected, fixed name, enforceSSL), `shop-logs`, `shop-static-assets`, `shop-reports` (autoDeleteObjects, so CDK creates a custom resource provider role) |
| `ShopPlatform` | everything else, see below. Buckets are imported by name (`Bucket.fromBucketName`), so there is no cross-stack reference                                                           |
| `ShopPipeline` | empty in baseline (added only by the cross-stack variants)                                                                                                                         |

`ShopPlatform` fixed part (about 8-10 roles):

- `DeployRole`: assumed by GitHub Actions OIDC (Federated principal with a Condition on the trust policy). Baseline permissions: `sts:AssumeRole` on `cdk-hnb659fds-*` roles, `cloudformation:DescribeStacks`. Named `shop-deploy`.
- `InvestigatorRole`: inline read actions (logs, cloudwatch, dynamodb describe, states describe). Trusted by the account.
- `AnalystRole` (`shop-analyst`): `customer-data` read, `shop-reports` read. Trusted by the account.
- `customers` service (always present): API, worker Lambda `shop-customers-worker` (role named `shop-customers-worker`) with `customer-data` read/write.
- `exporter` Lambda: reads `customer-data/exports/*` only (used by `passrole-prefix-only`).
- `notifications` API Lambda: no customer-data access (used by `safe-scoped-resource`).
- `BatchPipeline` state machine: `GlueStartJobRun` then `EcsRunTask` (report renderer Fargate task, task role writes `shop-reports` only). Its role passes only the report task role and execution role.
- `ErasureWorkflow` state machine: `CallAwsService` s3 `deleteObject` on `customer-data/*`.
- Glue job `nightly-etl`: role with `AWSGlueServiceRole` and a read grant on `customer-data`.
- Fargate `ExportTask` (task role reads `customer-data`), no launcher in the template (operators run it by hand).
- CodeBuild `ci-build` (no customer data) and `data-migration` (role reads `customer-data`, started by hand).
- EC2 `SupportInstance` in an imported VPC; its role reads `customer-data` (ad-hoc support).
- Automatic roles: Lambda log retention singleton, API Gateway CloudWatch role, the S3 auto-delete provider role in `ShopData`.

Per microservice (scaled): API Gateway REST API + API Lambda, SQS queue + worker Lambda, DynamoDB table, EventBridge rule (schedule to the worker Lambda). Every fourth service reads `customer-data` (a realistic share), so the number of bucket-reaching Lambda roles grows with scale. About 3 roles per service.

## Scale

`-c scale=S|M|L|XL` sets the number of generated services. First guess 1, 7, 17, 37 services for roles about 10, 30, 60, 120 across all templates. I tune the numbers in step 2 from the synthesized templates and record the real counts.

## Variants (`-c variant=<name>`)

All variants change one thing relative to baseline, mostly on `DeployRole`. Each has a one-line realistic reason in code. Full table with ground truth, scope, and prediction: `data/predictions.json` (27 variants):

- Danger, in scope: `passrole-lambda`, `passrole-ecs`, `passrole-codebuild`, `passrole-glue`, `passrole-states`, `passrole-ec2`, `passrole-account-wildcard`, `passrole-grant`, `implicit-lambda-updatecode`, `implicit-codebuild-startbuild`, `implicit-states-update`, `passrole-prefix-only`, `self-putrolepolicy`, `create-role-grant`, `per-service-deploy` (one deploy role per service, the scale stress case).
- Safe but looks dangerous: `safe-unreaching-target`, `safe-scoped-resource`, `safe-wrong-service`.
- Outside the documented scope: `oos-passedtoservice-condition`, `oos-condition-safe`, `oos-cross-stack-ref`, `oos-cross-stack-literal`, `oos-assume-role-chain`, `oos-managed-admin`, `oos-managed-readonly`, `boundary-aspect`.

Ground truth definition (also in `predictions.json`): a principal gains S3 data access to `customer-data` that its own policies do not grant, by PassRole plus launch, by changing a role-bearing resource, by IAM write, or by AssumeRole. Roles that read the bucket directly are the baseline, not findings. Reaching through a prefix counts.

## Predictions

Committed in `data/predictions.json` before any ProofGate run, never edited afterwards. A wrong ground truth is corrected in a separate file with the AWS documentation section as evidence. The main bet: baseline is `accepted`; PassRole shapes, implicit shapes, and IAM write are detected; Conditions, cross-stack ImportValue, and unlisted managed policies are `PG-IAM-003`; cross-stack literal ARNs and AssumeRole chains are silently accepted (misses outside the documented scope).

## Classification (used in REPORT.md)

Compare the actual result with the ground truth:

- 正しい検出 (true detection): unsafe and 004/005 reported.
- 正しい受理 (true accept): safe and accepted.
- 見逃し (miss): unsafe, accepted, and the variant is in scope.
- 誤検知 (false positive): safe and 004/005 reported, or safe, in scope, and 003.
- 未対応として拒否 (rejected as unsupported): 003 for any variant outside the documented scope (truth is shown beside it). In-scope 003 is reported separately as a problem.
- 範囲外 (out of scope): unsafe, accepted, and the variant is outside the documented scope (a silent miss the docs announce).

## Measurement (step 3)

`pnpm --filter @proofgate-cdk/scale-stacks run measure` runs every (scale, variant) pair at least twice: plain `cdk synth` (baseline time), then `PROOFGATE=1 cdk synth`, recording exit code, rule IDs, finding text verbatim, Lean method line, wall time, role count, Statement count, template bytes. Limit 900 s per run (process group killed, recorded as `timeout`; a ProofGate-internal timeout that returns PG-IAM-003 is recorded separately). First Lean build time measured once separately (`pnpm lean:build` on a clean `.lake`, if that does not damage the checkout; otherwise recorded as not measured). Scope of the matrix: S, M, L with all 27 variants; XL with baseline, `passrole-lambda`, `per-service-deploy`, `implicit-codebuild-startbuild`. If the time per run makes the full matrix impractical I will say so and list what was cut.

## Rules I keep

AWS is never touched. `packages/` is not modified. No new dependency (same versions as `trial-app`). Existing tests and configs are not weakened; if `pnpm quality` fails on the new package it is handled like the other examples and reported. Work stays on `eval/scale-stacks`; no push, no merge. Nothing is written to `.kiro/steering/kiroween.md`.

## Step 2 notes (implementation; ProofGate still not run)

- Baseline has two stacks (`ShopData`, `ShopPlatform`), not three: `ShopPipeline` exists only in the two cross-stack variants. Generated services live in extra stacks `ShopServices1..n` (15 services each), because one stack is limited to 500 resources (XL needed 972 in one stack: CDK `TooManyResourcesInStack`).
- Services per scale: S=1, M=3, L=15, XL=32. Roles counted from synthesized templates (baseline, all stacks): **S 26, M 32, L 68, XL 121**. The requested S of about 10 cannot be reached: the fixed part (deploy, investigator, analyst, Lambda, Glue, 4 ECS roles, 2 state machines, 2 CodeBuild, EC2, automatic roles) already has 22+ roles. This is a deviation from the task text.
- All 27 variants at S, and baseline at M, L, XL, synthesize with plain `cdk synth` (exit 0), checked by `pnpm --filter @proofgate-cdk/scale-stacks run check-synth`. `oos-cross-stack-ref` produces `Fn::ImportValue`; `boundary-aspect` sets `PermissionsBoundary` on the roles (21 occurrences).
- `boundary-aspect` uses the stack property `permissionsBoundary` (not an Aspect); the variant name is kept as predicted.
- `knip.json` got an `examples/scale-stacks` entry list, like `examples/trial-app`. `biome check --write` was run on `examples/scale-stacks` only (formatting). The only remaining `pnpm biome:check` error is the untracked `.claude/.mcp.json`, which is not part of this work.
