# ProofGate: a pre-deployment gate for AWS CDK, checked with Lean 4

This description is of the published version 1.3.2 (2026-11-29). What `main` adds after it is in `CHANGELOG.md` ("Unreleased"), in `devpost-entry.md` ("After the submission"), and in `docs/COVERAGE.md`.

## The problem

A CDK change can pass synthesis and still let someone read your customer data. Two IAM statements that each look reasonable, one role that may pass a role to Lambda and another that can read a bucket, together let the first role run code with the second role's access. Linters check statements one at a time, so they do not say "this principal can now reach this bucket through that role".

## Who it is for

Platform and security engineers who own CDK infrastructure, and application teams who want to say, in code next to their stack, which data must stay out of reach.

## What it does

ProofGate is a CDK validation plugin. During `cdk synth` it:

1. reads the synthesized CloudFormation and extracts a small typed model: roles, policies, trust relations, and the protected buckets. Anything it cannot read is rejected with the JSON path, never assumed safe;
2. writes the model as a Lean 4 module. For the `iam:PassRole` path, Lean computes the findings itself, and its kernel checks that its list equals the list that TypeScript computed;
3. stops the synthesis when there is a finding, and names the principal, the role, the service, and the bucket, with a suggested fix. If Lean and TypeScript disagree, or Lean cannot run, the stack is rejected too.

Three findings:

- `PG-IAM-004`: a path through `iam:PassRole` and one of 879 launch actions (Lambda, ECS, EC2, CodeBuild, Step Functions, Glue, and more, generated from the AWS Service Reference), or through a change of an existing Lambda function, CodeBuild project, or state machine.
- `PG-IAM-005`: a role that can change IAM itself.
- `PG-IAM-003`: anything ProofGate cannot read, or a disagreement between the two implementations.

## The demo: one stack, four steps

On `examples/vulnerable-app`, without an AWS account:

1. Plain `cdk synth`: exit 0.
2. `cdk synth` with ProofGate: exit 1, `DeveloperRole ... can pass role ProtectedDataRole ... to lambda.amazonaws.com and launch it (lambda:CreateFunction); ProtectedDataRole ... can access protected bucket arn:aws:s3:::proofgate-protected-data`.
3. Remove one statement (`iam:PassRole`, 8 lines).
4. The same stack with ProofGate: exit 0. The wide Lambda permissions are still there; ProofGate rejects the path, not wide permissions by themselves.

`pnpm demo:fix` runs all four steps and checks them, and every CI run of the repository shows them. On this stack ProofGate adds about 3 seconds to the rejected synth (5 s against 1.5 s) and about 0.7 s to the fixed one (2.1 s against 1.4 s).

## How we checked it

- 58 decisions of the real IAM engine (`iam:SimulateCustomPolicy`) are written into the Lean project and compared with the rule.
- 2,000 generated cases per run compare an independent oracle, the TypeScript evaluator, and Lean. They found 532 missed paths in an early version; two bugs caused them, and both are fixed (0 left).
- 84 realistic CDK stacks, with the expected result written and committed before each run. One prediction was wrong (RS-70); it is described in [`kiro-usage.md`](kiro-usage.md).
- The 91 AWS escalation paths of pathfinding.cloud: 60 are reported, including 46 of 47 paths that pass a role. This reproduces the preconditions of each path in a two-role model; it does not show working attacks.
- A fictional shop application with 27 variants and up to 121 roles (about 600 KB of templates): after the fix of 1.3.2, 14 of the 15 dangerous variants are found and no safe variant is rejected. At the largest size the check took 29 to 42 s (measured before 1.3.2, on a variant that avoids `EcsRunTask`). The one miss is a path across stacks (see Limits).

## Bugs we found in our own releases

- 1.2.0 missed an `iam:PassRole` Resource without `:role/` (for example `arn:aws:iam::123456789012:*`). Writing the rule over strings, to prove Lean's computation equal to it, showed the gap. Fixed in 1.2.1.
- 1.3.0 could keep `cdk synth` waiting for ever when many roles can pass each other. A scale measurement showed it. Fixed in 1.3.1 with time limits that end in a rejection, never in a pass.
- 1.3.1 rejected a whole stack that contains a Step Functions `EcsRunTask`, because CDK writes its Resource with `Fn::Select`. An application written the ordinary way showed it. Fixed in 1.3.2. The fix reads more templates and can add findings; it removes none.

## Why Frankenstein

ProofGate stitches together parts that are not usually combined:

- AWS CDK's validation plugin API;
- the Lean 4 theorem prover: a generated module holds the model, Lean computes the findings, and its kernel checks them against TypeScript's;
- data generated from the AWS Service Reference;
- the 91 AWS privilege-escalation paths of Datadog's pathfinding.cloud (Apache-2.0), used as a benchmark;
- an independent test oracle, checked against decisions of the real IAM engine.

## How it compares

On the same stack, cdk-nag 3.1.0 (`AwsSolutionsChecks`) reports three wildcard findings before the fix and two after, statement by statement. ProofGate reports one path before the fix and nothing after. Both flag the `iam:PassRole` statement, for different reasons. The tools answer different questions and can run together. The comparison was measured with ProofGate 1.2.0; the demo gives the same verdicts with 1.3.2. Details, raw outputs, and limits are in [`docs/submission/comparison.md`](comparison.md).

## Limits

- Not modeled: protected resources other than S3 buckets (the protected target is S3 only), SCPs, permissions boundaries, resource policies, explicit deny, conditions, role chains, IAM users and groups, and changes after deployment.
- Paths across stacks are not seen. ProofGate checks one template at a time; a deploy role in one stack and the roles it passes in another stack are not joined.
- Lean proves that its computation equals a rule written over request strings, and checks each stack against it. The rule is our model of IAM, compared with 58 decisions of the real IAM engine. It does not prove IAM or CloudFormation semantics, the extractor, or the generated tables.
- The extractor, the input normalization, and the generated tables are trusted. They are tested against an independent oracle.
- Two smaller shapes of the rules still use Booleans that TypeScript computes.

## Try it

- Video (2 min 33 s): https://youtu.be/4JCRq6Zv5I0
- Site: https://mashharuki.github.io/proofgate/ (overview and quick start).
- Guide: [`docs/GETTING_STARTED.en.md`](../GETTING_STARTED.en.md), with a GitHub Codespace, a local run, or the CI log.
- npm: `@proofgate-cdk/cdk-plugin` 1.3.2.
- License: Apache-2.0.

## Built with Kiro

Developed in Kiro IDE from 2026-11-18, through eight specs with approval checkpoints, steering files, a quality-gate hook, and MCP servers. See [`docs/submission/kiro-usage.md`](kiro-usage.md).
