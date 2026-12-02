# Design: proofgate-coverage-expansion, Step 1 (more role-bearing types)

Requirements: [requirements.md](./requirements.md). Evidence: [data-verification.md](./data-verification.md). Ledger: `docs/COVERAGE.md`.

## 1. New kinds

| Kind | CloudFormation type | Role | ARN shape used for matching | Name | Missing role |
| --- | --- | --- | --- | --- | --- |
| `ec2-instance` | `AWS::EC2::Instance` | `IamInstanceProfile` (profile name: `Ref` of a local profile, or a literal name) -> the profile's role | `arn:<p>:ec2:<r>:<a>:instance/<name>` | always generated (opaque) | not modeled |
| `ec2-launch-template` | `AWS::EC2::LaunchTemplate` | `LaunchTemplateData.IamInstanceProfile.Name` (as above) or `.Arn` (`Fn::GetAtt [Profile, Arn]` of a local profile, or a literal profile ARN) | `...:ec2:<r>:<a>:launch-template/<name>` | always generated | not modeled |
| `ecs-task` | `AWS::ECS::TaskDefinition` | `TaskRoleArn` | `...:ecs:<r>:<a>:task/<name>` | always unknown (`<cluster>/<id>`) | `roleUnknown` |
| `sagemaker-notebook-instance` | `AWS::SageMaker::NotebookInstance` | `RoleArn` | `...:sagemaker:<r>:<a>:notebook-instance/<name>` | `NotebookInstanceName` | not modeled |
| `apprunner-service` | `AWS::AppRunner::Service` | `InstanceConfiguration.InstanceRoleArn` | `...:apprunner:<r>:<a>:service/<name>/<id>` | `ServiceName`, then `/` and an unknown ID | not modeled |
| `batch-job-definition` | `AWS::Batch::JobDefinition` | `ContainerProperties.JobRoleArn` | `...:batch:<r>:<a>:job-definition/<name>` or `.../<name>:<revision>` | `JobDefinitionName` | `roleUnknown`; also when a role is set in `EcsProperties` or `NodeProperties` |
| `agentcore-runtime` | `AWS::BedrockAgentCore::Runtime` | `RoleArn` | `...:bedrock-agentcore:<r>:<a>:runtime/<name>` | always unknown | not modeled |
| `agentcore-code-interpreter` | `AWS::BedrockAgentCore::CodeInterpreterCustom` | `ExecutionRoleArn` | `...:bedrock-agentcore:<r>:<a>:code-interpreter-custom/<name>` | always unknown | not modeled |

"Missing role" means the role property is absent. A property that is present but cannot be read stays `roleUnknown` for every kind, as today.

## 2. Matching

`RESOURCE_SHAPES` gets an optional list of name suffixes: the ARN is the head, the name, and one of the suffixes. App Runner has the suffix `/` followed by any run without a colon (NSTAR); Batch has the empty suffix and `:` followed by NSTAR. A name that is always unknown is NSTAR, so only patterns that can denote some ARN of the right shape count. The unnamed branch (opaque name, wildcard after the separator) also uses the suffixes. The oracle gets its own copy written from this text, not from the code.

## 3. Resolver

Unchanged for the new types (`ref: "keep"`): `Ref` and `Fn::GetAtt` of them read as `*` as before. A statement written for one instance or one notebook therefore counts for every instance or notebook of the template: more findings, never fewer. Exact reading is ledger row G-R1 and needs the user's approval.

## 4. Lean

No change. Each row of `generatedImplicit` is three Booleans and does not name the kind. The batch harness and the mutants are unchanged.

## 5. Predictions (written before the rule code)

pathfinding.cloud, 91 paths: 72 reported (64 `PG-IAM-004`, 8 `PG-IAM-005`), 19 accepted. The 12 new findings: `ssm-001`, `ssm-002`, `ec2-002`, `ec2instanceconnect-003`, `ec2-005`, `ecs-006`, `sagemaker-004`, `sagemaker-005`, `apprunner-002`, `batch-002`, `bedrock-002`, `bedrock-004`. Still accepted: `bedrock-007`, `glue-002`, `cloudformation-002`, `cloudformation-005`, `codedeploy-001`, the 8 `principal-access` and 6 `self-escalation` paths.

Real-stack Patterns RS-85 to RS-94 are in `examples/real-stacks/src/coverage-probe/` with predictions in `data/coverage-probe-predictions.json`.

## 6. Risks

- Every new kind adds rows to `generatedImplicit` (resources x principals x buckets). The rows are Booleans; the kernel check stays small.
- An existing Pattern or trial variant whose role holds one of the new actions on `*` now gets a finding. Each one is listed with a reason.
