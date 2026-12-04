# ProofGate

English | [日本語](README.ja.md)

## Links

- Site, with a quick start: https://mashharuki.github.io/proofgate/
- Demo video (2 min 33 s): https://youtu.be/4JCRq6Zv5I0
- npm: [`@proofgate-cdk/cdk-plugin`](https://www.npmjs.com/package/@proofgate-cdk/cdk-plugin) 1.3.2
- Try it without installing anything: [Getting started](docs/GETTING_STARTED.en.md) (a GitHub Codespace, no AWS account, about 10 minutes)
- Slides: [English](slides/out/deck.en.pdf), [日本語](slides/out/deck.pdf)

## Short description

ProofGate is a formal-verification-based security tool for AWS CDK. It detects unintended IAM access paths to protected S3 buckets and stops the deployment before it happens. For the `iam:PassRole` path, Lean 4 computes the findings and a theorem ties the computation to the rule; for the other paths, Lean 4 checks results that TypeScript computes.

![ProofGate in one picture: the CDK app is synthesized to a CloudFormation template, the IAM extractor feeds a TypeScript evaluator and a Lean 4 check, an agreement gate compares the two, and the stack is deployed or blocked. The path shown at the bottom is iam:PassRole, a Lambda permission, and a protected S3 bucket.](docs/images/proofgate-architecture-en.png)

_An illustration of one shape, the `iam:PassRole` path. The two implementations must agree, or the stack is blocked. The other shapes, and what Lean 4 does and does not prove for each, are in [docs/PROOFS.md](docs/PROOFS.md)._

## Description

ProofGate is a CDK validation plugin. It reads the CloudFormation that `cdk synth` produces, builds a small model of roles, policies, trust, and the protected buckets, and stops the synthesis when a principal can reach a protected bucket through another role. The message names the principal, the role, the service, and the bucket, with a suggested fix.

Four findings (`PG-IAM-006` and the wider `PG-IAM-004` and `PG-IAM-005` are in `main` after 1.3.2 and not yet on npm; see the [CHANGELOG](CHANGELOG.md)):

- `PG-IAM-004`: a path to a protected bucket, through `iam:PassRole` and a launch action (879 actions from the AWS Service Reference), or through a change of an existing resource that already runs as such a role (Lambda function, CodeBuild project, state machine, and in `main` also EC2 instance, launch template, ECS task definition, SageMaker notebook, App Runner service, Batch job definition, Bedrock AgentCore runtime and code interpreter).
- `PG-IAM-005`: a role that can change IAM itself (and, in `main`, one that can create credentials for an IAM user).
- `PG-IAM-006`: a protected bucket that anyone on the internet can reach: the guest role of a Cognito identity pool, or a bucket policy with `Principal: "*"` (only in `main`).
- `PG-IAM-003`: anything ProofGate cannot read, or a disagreement between its two implementations. It is rejected, never assumed safe.

The demo needs no AWS account: plain `cdk synth` exits 0; with ProofGate it exits 1 with `PG-IAM-004`; remove one statement; with ProofGate it exits 0. Every CI run shows the four steps.

How it was checked (details and limits in [docs/PROOFS.md](docs/PROOFS.md) and [docs/REAL_STACKS.md](docs/REAL_STACKS.md)):

- 58 decisions of the real IAM engine, compared with the rule.
- 2,000 generated cases per run (an independent oracle, TypeScript, and Lean). They found 532 missed paths in an early version; both causes are fixed.
- 113 realistic CDK stacks (84 up to 1.3.2), with the expected result committed before each run.
- 78 of the 91 paths of pathfinding.cloud (60 with 1.3.2), which reproduces the preconditions of each path, not working attacks.
- Three bugs in our own releases (1.2.1, 1.3.1, 1.3.2), found by these checks and fixed.

Not modeled: protected resources other than S3 buckets (the protected target is S3 only), SCPs, permissions boundaries, resource policies other than the public bucket policy above, explicit deny, conditions (a public bucket policy statement with a condition is rejected, not evaluated), role chains, IAM users and groups, and paths across stacks ([docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md)). The known gaps, one row each, are in [docs/COVERAGE.md](docs/COVERAGE.md). Lean checks a model that TypeScript builds; it does not prove IAM or CloudFormation semantics.

Built with Kiro IDE (specs, steering, a hook, MCP): [docs/submission/kiro-usage.md](docs/submission/kiro-usage.md). ProofGate does not depend on Kiro at runtime.

## The problem

Two IAM statements can each look reasonable and still combine into a path to your data. A path through `iam:PassRole` needs four things together:

1. A principal holds `iam:PassRole` for a target role.
2. The same principal holds a launch action that hands a role to a service (Lambda, ECS, EC2, CodeBuild, Step Functions, and others).
3. The target role trusts that service.
4. The target role can reach a protected S3 bucket.

Linters check statements one at a time and do not say "this principal can now reach this bucket through that role". Two more shapes need no `iam:PassRole`: changing an existing function, project, or state machine that runs as a role that reaches the bucket, and a role that can change IAM itself.

## Approach

1. **Extract.** The plugin reads the templates of `cdk synth` and builds a model that does not depend on CDK. A syntax it does not support is rejected with its JSON path.
2. **Evaluate.** A TypeScript evaluator lists the findings.
3. **Check with Lean.** The model is written as a Lean 4 module. For the `iam:PassRole` path, Lean computes the findings itself; the computation is proved equal to a rule written over AWS request strings ([docs/PROOFS.md](docs/PROOFS.md)). Lean's kernel checks that its list equals the TypeScript list. If they differ, or Lean cannot run, the stack is rejected. Lean runs under a time limit.
4. **Report.** Findings become CDK violations with exit code 1.

The extractor, the input normalization, the generated AWS tables, and the assumption that the template is what gets deployed are trusted, and tested against an independent oracle.

## Getting started

Requirements: Node.js 26 or later, and Lean 4 with Lake, installed with [elan](https://github.com/leanprover/elan).

```bash
npm install @proofgate-cdk/cdk-plugin
```

```ts
import { App, Validations } from "aws-cdk-lib";
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";

const app = new App();

// Register only with PROOFGATE=1, so that ordinary synth and deploy runs are unchanged.
if (process.env.PROOFGATE === "1") {
  Validations.of(app).addPlugins(
    new ProofGateValidator({ protectedBucketArns: ["arn:aws:s3:::production-data"] }),
  );
}
```

```bash
PROOFGATE=1 npx cdk synth
```

Use a literal bucket ARN with a fixed bucket name. A violation exits with code 1.

More:

- [Getting started](docs/GETTING_STARTED.en.md): the demo in four steps, and a stack you write yourself.
- [Adoption guide](docs/ADOPTION.md) (Japanese, with English summaries): common `PG-IAM-003` causes, how to answer each finding, and the supported syntax.
- [Development and releases](docs/DEVELOPMENT.md), and the [CHANGELOG](CHANGELOG.md).

License: Apache-2.0.
