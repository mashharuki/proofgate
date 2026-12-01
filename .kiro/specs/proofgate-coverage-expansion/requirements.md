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
