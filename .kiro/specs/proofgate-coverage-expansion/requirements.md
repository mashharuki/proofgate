# Requirements: proofgate-coverage-expansion

Status: started on 2026-11-30 at the user's request ("implement as far as possible in the four days before the Kiroween deadline", 2026-11-30). The user asked for the gaps to be written down and modeled first. Requirements 1 to 3 are the first step; later steps are listed in the ledger (`docs/COVERAGE.md`) and need the user's choice before they start.

## Introduction

ProofGate reports three shapes today: `iam:PassRole` with a launch action (`PG-IAM-004`), a change of an existing Lambda function, CodeBuild project, or state machine that already runs as a role (`PG-IAM-004`, spec `proofgate-implicit-role-paths`), and a role that changes IAM itself (`PG-IAM-005`). Of the 91 AWS paths of pathfinding.cloud, 60 are reported and 31 are accepted. 16 of the 31 are paths without `iam:PassRole` on services other than the three of the first set.

The second shape is table-driven: a resource type that runs as a role (`packages/extractor/src/role-bearing.ts`), the shape of its ARN (`RESOURCE_SHAPES` in `core`), and the actions that change it (`packages/core/src/implicit-actions.ts`). Lean receives three Booleans per row and does not depend on the resource kind. Widening this table is the cheapest way to add services, and it only adds findings.

## Requirement 1: The gap ledger

1. `docs/COVERAGE.md` SHALL list every known gap: misses (an unsafe template is accepted), over-rejections (a safe template is `PG-IAM-003`), and the protected-asset scope (only S3). Each row names the edge kind, the services, the source (pathfinding.cloud ID, incident, or Pattern), whether the template shows it, whether `Condition` must be read, the Lean shape, the effort, and the direction (adds findings, or accepts more).
2. A row that would accept more templates SHALL be marked as needing the user's approval.

## Requirement 2: More role-bearing resource types (paths without iam:PassRole)

1. The extractor SHALL read these resource types as resources that run as a role: `AWS::EC2::Instance` (through its instance profile), `AWS::EC2::LaunchTemplate` (through `LaunchTemplateData.IamInstanceProfile`), `AWS::ECS::TaskDefinition` (`TaskRoleArn`), `AWS::SageMaker::NotebookInstance`, `AWS::AppRunner::Service` (`InstanceConfiguration.InstanceRoleArn`), `AWS::Batch::JobDefinition` (`ContainerProperties.JobRoleArn`), `AWS::BedrockAgentCore::Runtime`, and `AWS::BedrockAgentCore::CodeInterpreterCustom`.
2. An action SHALL enter the table only with a row in `data-verification.md` (page, what it says, date). An action whose page does not settle the behavior SHALL stay out and be listed in the ledger.
3. A role that cannot be identified SHALL be `roleUnknown` (rejected with `PG-IAM-003` when a principal can change the resource), as today. For ECS task definitions and Batch job definitions, a missing task or job role SHALL also be `roleUnknown`, because on EC2 capacity the container can reach the instance role (ECS developer guide). For the other new types a missing role property means the resource has no role credentials and the resource is not modeled.
4. The value resolver SHALL NOT change for the new types: a `Ref` or `Fn::GetAtt` of them keeps reading as `*`. Exact reading would narrow `Resource` values and could remove findings, which needs the user's approval.
5. The rule SHALL only add findings or rejections. Existing Patterns, the trial app, and the benchmark SHALL be rerun; every changed result is listed with a reason.
6. The independent oracle SHALL get its own ARN shapes for the new kinds, and the model-level generator SHALL draw the new kinds, so that oracle, evaluator, and Lean are compared on them.

## Requirement 3: Evidence

1. Predictions for new Patterns and for the benchmark SHALL be written before the rule code runs on them.
2. `docs/SUPPORTED_IAM.md`, `docs/ASSUMPTIONS.md`, and `docs/REAL_STACKS.md` (and the English file) SHALL describe the new types and their over-approximations, in Japanese with English next to it.
3. `.kiro/steering/kiroween.md` SHALL get a row for the session.

## Out of scope for the first step

Everything that accepts more templates (reading `Condition` on permission statements, customer managed policies, IAM users and groups), new rule IDs (external principals such as an unauthenticated Cognito identity pool or GitHub OIDC without `sub`), and protected assets other than S3. They are in the ledger with their direction.

## Step 3 (2026-12-03): public principals, first shape (gap G-D2, Cognito guest role)

Requirement 4. A guest (unauthenticated) identity of a Cognito identity pool gets temporary credentials of the pool's unauthenticated role without any sign-in (Cognito developer guide). If that role reaches a protected bucket, anyone on the internet reaches it.

1. The extractor SHALL read `AWS::Cognito::IdentityPool` (`AllowUnauthenticatedIdentities`) and `AWS::Cognito::IdentityPoolRoleAttachment` (`IdentityPoolId`, `Roles.unauthenticated`), and put an exposure in the model for every attachment that names an unauthenticated role.
2. THE rule SHALL report a finding with the new rule ID `PG-IAM-006` for an exposure whose pool allows guest identities (or cannot be read: an unreadable value counts as allowing) and whose role can access a protected bucket, one finding per exposure and bucket. A role in `allowedPassRoleTargets` is excluded (the user's earlier decision for the paths without `iam:PassRole`).
3. An unauthenticated role that cannot be identified (parameter, import, role outside the template) on a pool that allows guests SHALL be `PG-IAM-003`, because ProofGate cannot tell what the public can reach. A pool that does not allow guests, or an attachment without `unauthenticated`, SHALL be accepted as before. The authenticated role SHALL NOT be read (it needs a sign-in; ledger G-D2b).
4. THE rule SHALL only add findings or rejections. The trust policy of the role (a `Federated` principal with Conditions) is not read: the role is read as assumable by the pool, which only adds findings. Lean is unchanged: the rows reuse the Boolean rows of `PolicyWritePath` (the `shape` field is a label that no theorem reads), so the Lean check is a check of Booleans that TypeScript computes, like the other two shapes.
5. Predictions SHALL be committed before the rule code (`examples/real-stacks/data/exposure-probe-predictions.json`).

New rule ID: the user approved a new ID for the earlier class (self-escalation) and the research file lists class D (exposure) as a separate class, so `PG-IAM-006` is proposed here; it is renamed if the user prefers another.

## Step 4 (2026-12-03): public principals, second shape (gap G-D3, bucket policy of a protected bucket)

Requirement 5. A bucket policy with `Effect: Allow` and `Principal: "*"` (or `{"AWS": "*"}`) gives everyone, including callers that are not signed in, the actions of the statement (S3 user guide, IAM user guide). If those actions reach a protected bucket, the protected bucket is public.

1. The extractor SHALL read `AWS::S3::BucketPolicy`. For each `Allow` statement whose `Principal` is `"*"` or `{"AWS": "*"}` (also as arrays), it SHALL put a public exposure of kind `s3-bucket-policy` in the model, with the statement's actions and resources and its source path. A statement that has a `Condition`, a `NotPrincipal`, or a `Principal` that cannot be read SHALL be kept apart as a conditional statement (the model keeps the same data, flagged). `Deny` statements, and `Allow` statements whose `Principal` names an account, a role, a service, or a canonical user, SHALL be ignored (this step does not read them; ledger G-D3b).
2. THE rule SHALL report `PG-IAM-006` for an unconditional public statement whose actions and resources reach a protected bucket (the same notion of S3 access as for a role: an object action on the object set, or a bucket action that can give access, copy, or expire). One finding per statement and bucket. There is no exemption: a bucket that is protected is not public by decision; the way to accept a public bucket is not to list it in `protectedBucketArns`.
3. A conditional public statement that would reach a protected bucket without its `Condition` SHALL be `PG-IAM-003` ("a public bucket policy statement with a Condition (or a principal that cannot be read) reaches a protected bucket"), because ProofGate does not evaluate conditions such as `aws:SourceVpce` or `aws:Referer`. A conditional statement that reaches no protected bucket SHALL be accepted. A statement with `NotAction` or `NotResource` SHALL be `PG-IAM-003`, like in an identity policy.
4. A template with a public bucket policy statement SHALL NOT be accepted as an empty model, and SHALL NOT be refused for having no role ("No IAM roles were found"): a bucket policy can be the only thing that makes a bucket public. The model then has no roles and the exposure alone is checked.
5. THE rule SHALL only add findings or rejections. Lean is unchanged: the rows reuse the Boolean rows of `PolicyWritePath` with the label `public-policy`.
6. Predictions SHALL be committed before the rule code (`examples/real-stacks/data/bucket-policy-probe-predictions.json`).
