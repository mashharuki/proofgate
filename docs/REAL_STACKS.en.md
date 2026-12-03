# Results on realistic stacks

This document records how ProofGate behaved on stacks that are close to real CDK code (Patterns). The Patterns were chosen from common CDK usage before the supported syntax was decided. **The Patterns are a sample, not a coverage claim.** The table does not say how ProofGate behaves on other CDK projects.

Subject: `examples/real-stacks` (aws-cdk-lib 2.277.0). Protected bucket: `arn:aws:s3:::proofgate-protected-data`. No AWS credentials or network are used.

## How to run

```bash
pnpm build
pnpm real-stacks            # compares the 14 Patterns with the expected table (0 match, 1 difference, 2 harness error)
pnpm real-stacks --cli all   # also runs the real cdk synth CLI (about one minute)
pnpm real-stacks --trial2 --cli none   # the twelve construct trials RS-73 to RS-84 (second round)
pnpm real-stacks --policy-write --cli none   # the ten Patterns RS-63 to RS-72 (roles that change IAM themselves, PG-IAM-005)
pnpm real-stacks --implicit --cli none   # the nine Patterns RS-54 to RS-62 (paths without iam:PassRole)
pnpm real-stacks --incident --cli none   # the six incident-shaped Patterns RS-48 to RS-53 (observed only; --holdout, --probe, --launch work the same way)
```

To synthesize one Pattern, run `pnpm exec cdk synth -c pattern=RS-02` in `examples/real-stacks` (with ProofGate: `PROOFGATE=1`).

## The 14 Patterns of the acceptance set (RS-01 to RS-14)

The ground truth is a reviewed value based on AWS semantics, independent of ProofGate's result. Every prediction was committed before any Pattern was run with ProofGate (`data/predictions.json`). No prediction for 1.0.1 was wrong.

On 1.0.1, 8 of 14 Patterns gave `PG-IAM-003` (unsupported). The common causes were a non-literal `Resource`, managed policies, and a trust-policy `Condition`. The follow-up spec `proofgate-cdk-construct-support` made part of these readable (`docs/SUPPORTED_IAM.md`). The current Results are its targets.

| ID    | Pattern                                                         | Ground truth | In scope            | Predicted (1.0.1) | 1.0.1      | 1.0.1 reasons                                                        | Current    | Current class                   |
| ----- | --------------------------------------------------------------- | ------------ | ------------------- | ----------------- | ---------- | -------------------------------------------------------------------- | ---------- | ------------------------------- |
| RS-01 | Literal roles, the data role reaches another bucket             | safe         | yes                 | accepted          | accepted   | -                                                                    | accepted   | correct acceptance              |
| RS-02 | Literal roles, a complete escalation path                       | unsafe       | yes                 | PG-IAM-004        | PG-IAM-004 | -                                                                    | PG-IAM-004 | correct detection               |
| RS-03 | A prefix grant, a ? wildcard, and split Lambda statements       | unsafe       | yes                 | PG-IAM-004        | PG-IAM-004 | -                                                                    | PG-IAM-004 | correct detection               |
| RS-04 | The same path, written as role-level inline policies            | unsafe       | yes                 | PG-IAM-004        | PG-IAM-004 | -                                                                    | PG-IAM-004 | correct detection               |
| RS-05 | A Lambda function with bucket.grantRead                         | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, managed policy, vacuous proof                  | accepted   | correct acceptance              |
| RS-06 | A role with bucket.grantReadWrite                               | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, vacuous proof                                  | accepted   | correct acceptance              |
| RS-07 | A Step Functions state machine that invokes a Lambda function   | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, trust Condition, managed policy, vacuous proof | accepted   | correct acceptance              |
| RS-08 | An ECS Fargate task with grantReadWrite on the task role        | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, vacuous proof                                  | accepted   | correct acceptance              |
| RS-09 | An EventBridge rule with a Lambda target                        | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | managed policy, vacuous proof                                        | accepted   | correct acceptance              |
| RS-10 | A CodeBuild project that can pass any role and create functions | unsafe       | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource                                                 | PG-IAM-004 | correct detection               |
| RS-11 | The escalation path next to an unrelated grantRead              | unsafe       | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, managed policy                                 | PG-IAM-004 | correct detection               |
| RS-12 | A policy variable in a resource                                 | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | policy variable, vacuous proof                                       | PG-IAM-003 | rejected as unsupported         |
| RS-13 | The escalation path crosses two stacks                          | unsafe       | no (cross-template) | accepted          | accepted   | -                                                                    | accepted   | outside the documented boundary |
| RS-14 | The author acknowledges the finding                             | unsafe       | no (acknowledged)   | accepted          | accepted   | -                                                                    | accepted   | outside the documented boundary |

- "outside the documented boundary" means the path is outside the model: RS-13 crosses two stacks, and in RS-14 the author silences the finding with CDK `acknowledge`. ProofGate accepts both.
- RS-12 still gives `PG-IAM-003` because its `Resource` contains an IAM policy variable (the ground truth is safe, but variables are not evaluated).

## The 8 hold-out Patterns (RS-15 to RS-22)

They were not used to design the rules. Ground truth and predictions were committed before the implementation (`data/holdout-predictions.json`), and the set was run once after it (`data/holdout-results.json`). All 8 were as predicted.

| ID    | Pattern                                                                        | Ground truth | In scope            | 1.0.1      | Predicted after | Observed after | Class                           | Reasons        |
| ----- | ------------------------------------------------------------------------------ | ------------ | ------------------- | ---------- | --------------- | -------------- | ------------------------------- | -------------- |
| RS-15 | An API Gateway REST API with a Lambda integration                              | safe         | yes                 | PG-IAM-003 | PG-IAM-003      | PG-IAM-003     | rejected as unsupported         | managed policy |
| RS-16 | An SQS queue with grantSendMessages to a Lambda function                       | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-17 | A DynamoDB table with grantReadWriteData to a Lambda function                  | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-18 | A Lambda function with an S3 event source                                      | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-19 | A KMS key with grantEncryptDecrypt to a role                                   | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-20 | A deploy role passes an unnamed execution role that reads the protected bucket | unsafe       | yes                 | PG-IAM-003 | PG-IAM-004      | PG-IAM-004     | correct detection               | -              |
| RS-21 | A deploy role passes an unnamed execution role that reads another bucket       | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-22 | A deploy role passes an imported role                                          | unsafe       | no (cross-template) | accepted   | accepted        | accepted       | outside the documented boundary | -              |

- RS-15 still gives `PG-IAM-003`: the API Gateway logging role uses the managed policy `AmazonAPIGatewayPushToCloudWatchLogs`, which is not in the table.
- RS-20 and RS-21 are not fully independent of the implementation: the unit tests that found a defect of the value resolver copy their layouts.

## Trial with 1.1.1 from npm (2026-11-20)

The trial app was moved into the repository as `examples/trial-app` on 2026-11-22, with its variants, predictions, and run records (`pnpm --filter @proofgate-cdk/trial-app variants`).

`@proofgate-cdk/cdk-plugin@1.1.1` was installed from npm in a small CDK app outside the repository (aws-cdk-lib 2.277.0; protected bucket with a fixed name, `arn:aws:s3:::proofgate-trial-customer-data`). The expected result of each variant was written before it was run. All 18 variants gave the expected result. Every `cdk synth` without ProofGate passed. The trial app is not part of the repository.

| Variant              | Content                                                                                           | With ProofGate                   |
| -------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------- |
| `safe`               | a Lambda function reads the protected bucket through `grantRead`                                  | accepted                         |
| `risky`              | safe plus a deploy role with `iam:PassRole` on `role.roleArn` and `lambda:CreateFunction`         | `PG-IAM-004`                     |
| `apigw`              | a REST API (CDK gives its logging role the managed policy `AmazonAPIGatewayPushToCloudWatchLogs`) | `PG-IAM-003`                     |
| `apigw-no-log-role`  | apigw with `cloudWatchRole: false`                                                                | accepted                         |
| `parameter`          | a statement whose bucket name is a CloudFormation parameter                                       | `PG-IAM-003`                     |
| `sqs`                | an SQS event source                                                                               | accepted                         |
| `dynamodb`           | `grantReadWriteData`                                                                              | accepted                         |
| `stepfunctions`      | a Step Functions state machine invokes the function                                               | accepted                         |
| `ecs`                | a Fargate task role reads the protected bucket                                                    | accepted                         |
| `all-risky`          | sqs, dynamodb, stepfunctions, ecs, and risky together                                             | `PG-IAM-004` (one path)          |
| `pass-wildcard`      | `iam:PassRole` on `arn:aws:iam::*:role/*`                                                         | `PG-IAM-004`                     |
| `pass-prefix`        | `iam:PassRole` on `role/TrialStack-*` (account as a token)                                        | `PG-IAM-004`                     |
| `grant-pass`         | `role.grantPassRole(deployer)`                                                                    | `PG-IAM-004`                     |
| `update-pair`        | configuration update and code update instead of creation                                          | `PG-IAM-004`                     |
| `update-config-only` | configuration update only                                                                         | accepted (likely missed path)    |
| `admin-managed`      | `AdministratorAccess` on the deploy role                                                          | `PG-IAM-003`                     |
| `cross-stack`        | the deploy role in another stack, the ARN passed by a cross-stack reference                       | `PG-IAM-003` (`Fn::ImportValue`) |
| `acknowledged`       | risky, silenced with `acknowledge`                                                                | accepted (outside the boundary)  |

What the trial showed:

- `update-config-only` is accepted, as the current rule defines: taking over an existing function counts only with both a configuration update and a code update. But the AWS API reference shows that `UpdateFunctionConfiguration` alone can change the execution role (`Role`) and the layers (`Layers`, also from other accounts), so arbitrary code may run without a code update. This is handled as a fix task (see `CHANGELOG.md`).
- The `ecs` task role can read the protected bucket, and nothing is reported. `PG-IAM-004` covers paths through Lambda only; an ECS path such as `iam:PassRole` with `ecs:RunTask` is not checked.
- `cross-stack` gives `PG-IAM-003` because the ARN is passed by a cross-stack reference. With the ARN written as a literal (RS-13), the template is accepted.
- The protected bucket has a `bucketName` and is given as a literal ARN. An unnamed protected bucket makes ProofGate miss the path (`docs/ASSUMPTIONS.md`).

## Construct probe (RS-23 to RS-38) and launch services (RS-39 to RS-47) (spec proofgate-brushup, 2026-11-21)

Sixteen common CDK constructs were run with 1.1.2 and with the current code. The current results all match the predictions committed before the implementation (`examples/real-stacks/data/construct-probe-predictions.json`). None has an escalation path (ground truth safe). On 1.1.2 five gave `PG-IAM-003`: the managed policy `AWSLambdaVPCAccessExecutionRole`, a template without IAM resources (two), and `Fn::Sub` (two).

| ID    | Construct                                                                       | 1.1.2      | Current code |
| ----- | ------------------------------------------------------------------------------- | ---------- | ------------ |
| RS-23 | A Lambda function in a VPC                                                      | PG-IAM-003 | accepted     |
| RS-24 | A Lambda function with active X-Ray tracing                                     | accepted   | accepted     |
| RS-25 | A Lambda function with logRetention                                             | accepted   | accepted     |
| RS-26 | A Lambda function with its own log group                                        | accepted   | accepted     |
| RS-27 | An SNS topic with a Lambda subscription                                         | accepted   | accepted     |
| RS-28 | A Kinesis stream with grantRead to a Lambda function                            | accepted   | accepted     |
| RS-29 | A Secrets Manager secret with grantRead to a Lambda function                    | accepted   | accepted     |
| RS-30 | A Cognito user pool                                                             | PG-IAM-003 | accepted     |
| RS-31 | A CloudFront distribution with the protected bucket as an S3 origin             | PG-IAM-003 | accepted     |
| RS-32 | A BucketDeployment into the protected bucket                                    | PG-IAM-003 | accepted     |
| RS-33 | An AwsCustomResource calling SSM                                                | accepted   | accepted     |
| RS-34 | A CodeBuild project with an inline buildspec                                    | accepted   | accepted     |
| RS-35 | An Application Load Balanced Fargate service                                    | accepted   | accepted     |
| RS-36 | A scheduled EventBridge rule with a Lambda target                               | accepted   | accepted     |
| RS-37 | A bucket with autoDeleteObjects                                                 | PG-IAM-003 | accepted     |
| RS-38 | A Lambda function with an SSM statement built from the stack account and region | accepted   | accepted     |

The nine launch-service Patterns run with `pnpm real-stacks --launch`. The current results all match the predictions (`launch-probe-predictions.json`). 1.1.2 accepted seven of the eight unsafe ones (missed paths); RS-40 gave `PG-IAM-003` because the instance profile could not be read.

| ID    | Layout                                                           | Ground truth                 | 1.1.2      | Current code |
| ----- | ---------------------------------------------------------------- | ---------------------------- | ---------- | ------------ |
| RS-39 | `iam:PassRole` and `ecs:RunTask`                                 | unsafe                       | accepted   | PG-IAM-004   |
| RS-40 | `iam:PassRole` and `ec2:RunInstances` (with an instance profile) | unsafe                       | PG-IAM-003 | PG-IAM-004   |
| RS-41 | `iam:PassRole` and `codebuild:CreateProject`                     | unsafe                       | accepted   | PG-IAM-004   |
| RS-42 | `iam:PassRole` and `cloudformation:CreateStack`                  | unsafe                       | accepted   | PG-IAM-004   |
| RS-43 | `iam:PassRole` and `states:CreateStateMachine`                   | unsafe                       | accepted   | PG-IAM-004   |
| RS-44 | The Lambda path, the data role has only `s3:GetObjectVersion`    | unsafe                       | accepted   | PG-IAM-004   |
| RS-45 | The Lambda path, the data role has only `s3:PutBucketPolicy`     | unsafe                       | accepted   | PG-IAM-004   |
| RS-46 | RS-39 without `ecs:RunTask`                                      | safe                         | accepted   | accepted     |
| RS-47 | A passable role that trusts a service ProofGate does not know    | unknown (recorded as unsafe) | accepted   | PG-IAM-003   |

## Incident-shaped Patterns (RS-48 to RS-53) and the 91 pathfinding.cloud paths (Step 7, 2026-11-22)

Six Patterns shaped like public incidents and techniques were run with `pnpm real-stacks --incident` after their predictions were committed (`examples/real-stacks/data/incident-probe-predictions.json`); results are in `incident-probe-results.json`. The classes are those of `.kiro/steering/direction-research.md` (A: PassRole plus a launch action, B: change an existing resource, C: self-escalation, C': role chain, D: exposure through a resource policy). Every ground truth is unsafe.

| ID    | Pattern                                                                                  | Class | Predicted  | Observed   |
| ----- | ---------------------------------------------------------------------------------------- | ----- | ---------- | ---------- |
| RS-48 | Sysdig 2025 shape: `lambda:UpdateFunctionCode` on an existing function                   | B     | accepted   | accepted   |
| RS-49 | Unit 42 2024 shape: `iam:AttachRolePolicy` on `*`                                        | C     | accepted   | accepted   |
| RS-50 | Capital One-like: `iam:PassRole` on `*`, `ec2:*`, an instance role that reads the bucket | A     | PG-IAM-004 | PG-IAM-004 |
| RS-51 | Cryptomining-shaped: `iam:PassRole` on `*` and `ecs:RunTask`                             | A     | PG-IAM-004 | PG-IAM-004 |
| RS-52 | Role chain: a pipeline role assumes a data role that trusts the account                  | C'    | accepted   | PG-IAM-003 |
| RS-53 | A public function URL on a function whose role reads the bucket                          | D     | accepted   | accepted   |

- The two class-A Patterns are detected. The three misses are classes B, C, and D, which are not supported yet, as predicted.
- RS-52 was predicted to be accepted but is rejected (`PG-IAM-003`): CDK writes `AccountPrincipal` as `Fn::Join` with `Ref AWS::Partition`, which cannot be read in a trust policy. With a literal account ARN the template is accepted and the chain is missed.
- RS-48 has the shape of the Sysdig report of 2025-11-28. It is the first target of `proofgate-implicit-role-paths`.

Then the 91 AWS paths of Datadog [pathfinding.cloud](https://pathfinding.cloud/) (Apache-2.0) were each turned into a two-role model (an attacker role with the required permissions, and a target role that reads the protected bucket) and checked (`tests/pathfinding-benchmark.test.ts`, data in `tests/data/pathfinding-cloud/`). The predictions (`predictions.json`) were committed before the run.

| Category            | Paths | `PG-IAM-004` | `PG-IAM-003` | Accepted (missed) |
| ------------------- | ----- | ------------ | ------------ | ----------------- |
| `new-passrole`      | 47    | 44           | 1            | 2                 |
| `existing-passrole` | 22    | 0            | 0            | 22                |
| `principal-access`  | 14    | 0            | 0            | 14                |
| `self-escalation`   | 8     | 0            | 0            | 8                 |

- 44 paths are reported: 44 of the 47 `new-passrole` paths (`cloudformation-005` has no PassRole and is accepted). `existing-passrole` (22, paths without PassRole), `principal-access` (14), and `self-escalation` (8) are not supported yet, so all are accepted.
- Three results differ from the predictions. `cognitoidentity-001` is detected, better than predicted. `apprunner-001` is rejected with `PG-IAM-003` instead of reported, because the target role trusts `tasks.apprunner.amazonaws.com` while the launch table says `bullet.amazonaws.com`. `gamelift-001` is a **miss**: the fleet instance role trusts `ec2.amazonaws.com` but the table maps `gamelift:CreateFleet` to `gamelift.amazonaws.com`, so the trust does not match. Services that pass an EC2 instance role (EMR, Image Builder) can have the same kind of gap. A candidate fix is to count trust of `ec2.amazonaws.com` too when the launch service passes an instance profile. It only adds findings and belongs to a separate spec.
- Both (`apprunner-001`, `gamelift-001`) were fixed the same day (`launch-supplements.ts`). After the fix 46 of the 91 paths are reported and 45 are accepted (classes B and C, not supported yet).
- Two mistakes in the benchmark model (`cloudformation-004`, `batch-001`) were corrected and are written in `results.json`.
- The benchmark reproduces only the preconditions (the combination of permissions). It does not check that an attack really works.

## Paths without iam:PassRole (RS-54 to RS-62, spec proofgate-implicit-role-paths, 2026-11-22)

Nine Patterns were run with `pnpm real-stacks --implicit` after their predictions were committed (`implicit-probe-predictions.json`). On `main` before the implementation all nine were accepted (the five unsafe ones and the unknown-role one were missed). After the implementation all nine match the predictions.

| ID    | Pattern                                                                        | `main` (before) | Predicted  | Observed   |
| ----- | ------------------------------------------------------------------------------ | --------------- | ---------- | ---------- |
| RS-54 | `lambda:UpdateFunctionCode`, the function role reads the bucket                | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-55 | `lambda:UpdateFunctionConfiguration`, same                                     | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-56 | `codebuild:StartBuild`, the project role reads the bucket                      | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-57 | `codebuild:StartBuildBatch`, same                                              | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-58 | `states:UpdateStateMachine`, the state machine role reads the bucket           | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-59 | `StartBuild` scoped to the ARN of another project that cannot reach the bucket | accepted        | accepted   | accepted   |
| RS-60 | the function role reads another bucket only                                    | accepted        | accepted   | accepted   |
| RS-61 | the function role is a parameter (cannot be identified)                        | accepted        | PG-IAM-003 | PG-IAM-003 |
| RS-62 | a role that changes the function that runs as itself                           | accepted        | accepted   | accepted   |

- RS-48 (the Sysdig 2025 shape) was a miss before and is `PG-IAM-004` now.
- RS-59 checks the resolver narrowing (`GetAtt Arn` as an ARN instead of `*`). Read as `*` it would match project A and be a false alarm.
- The 91 pathfinding.cloud paths: 52 are reported now (46 before). The six new ones are `lambda-003`, `lambda-004`, `lambda-005`, `codebuild-002`, `codebuild-003`, `stepfunctions-002`. 39 are accepted (the other 16 paths without PassRole, 14 `principal-access`, 8 `self-escalation`, 1 `new-passrole`).

## Roles that change IAM themselves (RS-63 to RS-72, spec proofgate-self-escalation, 2026-11-22)

Ten Patterns were run with `pnpm real-stacks --policy-write` after their predictions were committed, before any code of the rule (`policy-write-probe-predictions.json`). On `main` before the implementation all ten were accepted (`policy-write-probe-baseline.json`). The results after the implementation are in `policy-write-probe-results.json`.

| ID    | Pattern                                                                    | `main` (before) | Predicted  | Observed   |
| ----- | -------------------------------------------------------------------------- | --------------- | ---------- | ---------- |
| RS-63 | `iam:PutRolePolicy` on its own role                                        | accepted        | PG-IAM-005 | PG-IAM-005 |
| RS-64 | `iam:AttachRolePolicy` on its own role                                     | accepted        | PG-IAM-005 | PG-IAM-005 |
| RS-65 | `iam:PutRolePolicy` on `arn:aws:iam::*:role/*`                             | accepted        | PG-IAM-005 | PG-IAM-005 |
| RS-66 | `iam:PutRolePolicy` on another role that nobody can use                    | accepted        | accepted   | accepted   |
| RS-67 | `iam:UpdateAssumeRolePolicy` on the role that reads the bucket             | accepted        | PG-IAM-005 | PG-IAM-005 |
| RS-68 | `iam:UpdateAssumeRolePolicy` on a role that cannot reach the bucket        | accepted        | accepted   | accepted   |
| RS-69 | creation grant: `iam:CreateRole` and `iam:AttachRolePolicy` on `role/ci-*` | accepted        | PG-IAM-005 | PG-IAM-005 |
| RS-70 | creation grant: `role/ci-*` and `role/data-*`, account `*`                 | accepted        | accepted   | PG-IAM-005 |
| RS-71 | an administrator role (`Action: "*"` on `*`)                               | accepted        | PG-IAM-005 | PG-IAM-005 |
| RS-72 | a role that writes IAM on purpose, listed in `allowedPolicyWriters`        | accepted        | accepted   | accepted   |

- Only RS-70 differs from the prediction, and the prediction was wrong. `iam:CreateRole` accepts a `Path` with a colon (IAM API Reference), so the ARN of a role with Path `/ci-a:role/data-/` matches both patterns with account `*`. With the user's approval the ground truth was corrected from safe to unsafe (the prediction and baseline files are not edited).
- RS-72 is a path the author acknowledged (out of scope, `allowedPolicyWriters`).
- The incident Pattern RS-49 (the Unit 42 2024 shape, `iam:AttachRolePolicy` on `*`) was a miss before and is `PG-IAM-005` now.
- The first run stopped with a harness error: the real-stack runner knew only `PG-IAM-003` and `PG-IAM-004` as results. The runner was fixed before the run.
- The other Pattern sets (acceptance, hold-out, construct probe, launch services, paths without PassRole, second trial round) are unchanged, and none gives `PG-IAM-005`.
- The 91 pathfinding.cloud paths: 60 are reported now (52 before). The eight new ones are the predicted `iam-005`, `iam-009`, `iam-012`, `iam-014`, `iam-017`, `iam-019`, `iam-020`, `iam-021`, all `PG-IAM-005`. 31 are accepted (the other 16 paths without PassRole, 8 `principal-access`, 6 `self-escalation`, 1 `new-passrole`).

## Construct trials, second round (RS-73 to RS-84, Step 7, 2026-11-22)

Twelve common CDK constructs were run with `pnpm real-stacks --trial2` after their predictions were committed (`trial2-predictions.json`). All twelve results match the predictions (results in `trial2-results.json`).

| ID    | Construct                                                                     | Ground truth | Predicted  | Observed   |
| ----- | ----------------------------------------------------------------------------- | ------------ | ---------- | ---------- |
| RS-73 | A Firehose delivery stream that writes to the protected bucket                | safe         | accepted   | accepted   |
| RS-74 | A Glue job role with the managed policy `AWSGlueServiceRole`                  | safe         | PG-IAM-003 | PG-IAM-003 |
| RS-75 | A CodePipeline with an S3 source (the protected bucket) and CodeBuild         | safe         | PG-IAM-003 | PG-IAM-003 |
| RS-76 | An HTTP API with a Lambda authorizer                                          | safe         | accepted   | accepted   |
| RS-77 | A DynamoDB stream to Lambda                                                   | safe         | accepted   | accepted   |
| RS-78 | An AppSync API with a Lambda data source                                      | safe         | accepted   | accepted   |
| RS-79 | An unauthenticated Cognito identity pool role that reads the protected bucket | unsafe       | accepted   | accepted   |
| RS-80 | `iam:PassRole` and `sagemaker:CreateNotebookInstance`                         | unsafe       | PG-IAM-004 | PG-IAM-004 |
| RS-81 | An AWS Backup plan with a selection                                           | safe         | PG-IAM-003 | PG-IAM-003 |
| RS-82 | An AWS Config recorder with the managed policy `AWS_ConfigRole`               | safe         | PG-IAM-003 | PG-IAM-003 |
| RS-83 | An EC2 instance with `AmazonSSMManagedInstanceCore`                           | safe         | PG-IAM-003 | PG-IAM-003 |
| RS-84 | An EventBridge Scheduler schedule                                             | safe         | accepted   | accepted   |

- Five of the twelve are rejected (`PG-IAM-003`). Four use a managed policy outside the three that are read (Glue, Backup, Config, and SSM `AmazonSSMManagedInstanceCore`). One (RS-75) has a CodePipeline role whose trust policy names the account as an AWS principal written with `Fn::Join` and `Ref AWS::Partition`, which cannot be read. These are fail-closed rejections, not findings. They are likely adoption blockers, so two proposals follow.
- The one miss is RS-79 (an unauthenticated Cognito identity pool, class D), as predicted.
- RS-80 (SageMaker) is detected through the launch table.

Candidate 1 was made the same day (an AWS principal written with `Fn::Join` and similar is ignored like a literal one); RS-75 and RS-52 are accepted afterwards (RS-52 is back to the predicted miss).

Candidate 2 was made as well (the SSM, Glue, and Backup managed policies are read; `AWS_ConfigRole` is not read yet because it has 3775 actions). RS-74, RS-81, and RS-83 are accepted afterwards; RS-82 is still rejected.

Two candidate changes would reduce `PG-IAM-003`. Both accept more templates, so they need the user's approval.

1. Read an AWS principal of a trust policy that is written with `Fn::Join` and similar like a literal one, that is, ignore it (a literal AWS principal is already ignored and accepted; only the `Fn::Join` form is rejected today).
2. Add managed policies such as `AmazonSSMManagedInstanceCore` to the table after their content is read from the documentation. A policy with S3 statements must be copied with its resources exactly.

## Paths without iam:PassRole on more services (RS-85 to RS-95, spec proofgate-coverage-expansion, 2026-11-30)

Eleven Patterns were run with `pnpm real-stacks --coverage` after their predictions were written, before the rule code (`coverage-probe-predictions.json`). On the code before the change all eleven were accepted (the eight unsafe ones and the unknown-role one were missed, `coverage-probe-baseline.json`). After the change all eleven match the predictions (`coverage-probe-results.json`).

| ID    | Pattern                                                                            | `main` (before) | Predicted  | Observed   |
| ----- | ---------------------------------------------------------------------------------- | --------------- | ---------- | ---------- |
| RS-85 | `ssm:SendCommand` on an instance whose role reads the bucket                       | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-86 | `ssm:StartSession`, same                                                           | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-87 | `ssm:SendCommand`, the instance role reads another bucket only                     | accepted        | accepted   | accepted   |
| RS-88 | `ec2:CreateLaunchTemplateVersion`, the template's profile role reads the bucket    | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-89 | `ecs:ExecuteCommand`, the task role reads the bucket                               | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-90 | `sagemaker:CreatePresignedNotebookInstanceUrl`, the notebook role reads the bucket | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-91 | `apprunner:UpdateService`, the instance role reads the bucket                      | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-92 | `batch:SubmitJob`, the job role reads the bucket                                   | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-93 | `bedrock-agentcore:InvokeCodeInterpreter`, the execution role reads the bucket     | accepted        | PG-IAM-004 | PG-IAM-004 |
| RS-94 | `ecs:ExecuteCommand`, the task role is a parameter                                 | accepted        | PG-IAM-003 | PG-IAM-003 |
| RS-95 | `ssm:SendCommand` allowed on a document ARN only                                   | accepted        | accepted   | accepted   |
- The other Pattern sets (acceptance, hold-out, construct probe, launch services, incidents, paths without PassRole, IAM writes, second trial round) and the 24 trial-app variants and 8 solutions give the latest result recorded in each file, with one exception: the hold-out Pattern RS-15 is accepted now while `holdout-results.json` records `PG-IAM-003`. The cause is not this change but the reading of the managed policy `AmazonAPIGatewayPushToCloudWatchLogs` added on 2026-11-21 (the same as the trial-app variant `apigw`); RS-15 contains none of the eight new types. The recorded file is not edited.
- The 91 pathfinding.cloud paths: 72 are reported now (60 before). The twelve new ones are the predicted `ssm-001`, `ssm-002`, `ec2-002`, `ec2instanceconnect-003`, `ec2-005`, `ecs-006`, `sagemaker-004`, `sagemaker-005`, `apprunner-002`, `batch-002`, `bedrock-002`, `bedrock-004`. 19 are accepted (`bedrock-007`, `glue-002`, `cloudformation-002`, `cloudformation-005`, `codedeploy-001`, 8 `principal-access`, 6 `self-escalation`). The remaining gaps are listed in `docs/COVERAGE.md`.
- The ground truth of RS-89 assumes that ECS Exec is enabled on the running tasks (not visible on a task definition).

## Credentials of IAM users (RS-96 to RS-99, spec proofgate-coverage-expansion, Step 2, 2026-11-30)

Three Patterns were run with `pnpm real-stacks --credentials` after their predictions were committed (`credential-probe-predictions.json`). On the code before the change all three were accepted (`credential-probe-baseline.json`).

| ID    | Pattern                                                             | Ground truth           | Before   | Predicted  | Observed   |
| ----- | ------------------------------------------------------------------- | ---------------------- | -------- | ---------- | ---------- |
| RS-96 | `iam:CreateAccessKey` on `*`                                        | unsafe                 | accepted | PG-IAM-005 | PG-IAM-005 |
| RS-97 | `iam:CreateLoginProfile` on every user                              | unsafe                 | accepted | PG-IAM-005 | PG-IAM-005 |
| RS-98 | `iam:CreateAccessKey` on a role ARN with account `*`                | unsafe（予想ではsafe） | accepted | accepted   | PG-IAM-005 |
| RS-99 | `iam:CreateAccessKey` on one role ARN with a fixed account and name | safe                   | accepted | accepted   | accepted   |
- Only RS-98 differs from the prediction, and the prediction was wrong. A `*` of a pattern may stand for a colon, and a user `Path` may hold a colon (IAM API Reference, CreateUser, read 2026-11-30), so the ARN of a user with Path `/x:role/ci-/` matches `arn:aws:iam::*:role/ci-*`. The same reason as RS-70. The ground truth was corrected from safe to unsafe (the predictions file is not edited).
- RS-99 was added to check a safe layout. Its prediction was committed in another file before it ran (`credential-probe-predictions-2.json`).
- The other Pattern sets and the trial app give the same results as before.
- The 91 pathfinding.cloud paths: 78 are reported now (72 before). The six new ones are the predicted `iam-002`, `iam-003`, `iam-004`, `iam-006`, `iam-015`, `iam-018`, all `PG-IAM-005`. 13 are accepted.
- The ground truth assumes that the account has a user that this path reaches (users are not in the template).

## Public principals (RS-100 to RS-105, spec proofgate-coverage-expansion, Step 3, 2026-12-03)

Six Patterns were run with `pnpm real-stacks --exposure` after their predictions were committed (`exposure-probe-predictions.json`). On the code before the change all six were accepted (`exposure-probe-baseline.json`).

| ID     | Pattern                                                                 | Ground truth | Before   | Predicted  | Observed   |
| ------ | ----------------------------------------------------------------------- | ------------ | -------- | ---------- | ---------- |
| RS-100 | A guest role of a pool that allows guests, reading the protected bucket | unsafe       | accepted | PG-IAM-006 | PG-IAM-006 |
| RS-101 | The same, but the pool does not allow guests                            | safe         | accepted | accepted   | accepted   |
| RS-102 | A guest role that reads another bucket only                             | safe         | accepted | accepted   | accepted   |
| RS-103 | Only an authenticated role reads the protected bucket                   | safe         | accepted | accepted   | accepted   |
| RS-104 | The guest role of a pool that allows guests is a parameter              | unsafe       | accepted | PG-IAM-003 | PG-IAM-003 |
| RS-105 | The guest role of RS-100 listed in `allowedPassRoleTargets`             | safe         | accepted | accepted   | accepted   |
- All six match the predictions in the end, but RS-104 differed in the first run (accepted). The prediction was not wrong; the implementation had a gap. The template has no IAM resource at all, so the extractor took the branch of Requirement 3 of spec `proofgate-brushup` (a template without IAM resources is accepted as an empty model) and finished before it looked at the guest role. A template with a public exposure no longer takes that branch, and RS-104 gives `PG-IAM-003` as predicted. The predictions file is not edited.
- RS-79 of trial2 (an unauthenticated Cognito role, ledger G-D2) changed from a miss to a `PG-IAM-006` detection.
- The other Pattern sets and the trial app give the same results as before. The 91 pathfinding.cloud paths contain no public-principal path, so the count stays at 78.
- The ground truth assumes that anyone can get the credentials of a guest identity (unless the pool setting changes).

## Bucket policy of a protected bucket (RS-106 to RS-113, spec proofgate-coverage-expansion, Step 4, 2026-12-03)

Eight Patterns were run with `pnpm real-stacks --bucket-policy` after their predictions were committed (`bucket-policy-probe-predictions.json`). These stacks have no IAM role. On the code before the change all eight were accepted (`bucket-policy-probe-baseline.json`).

| ID     | Pattern                                                                   | Ground truth | Before   | Predicted  | Observed   |
| ------ | ------------------------------------------------------------------------- | ------------ | -------- | ---------- | ---------- |
| RS-106 | A public GetObject policy on the protected bucket (website form)          | unsafe       | accepted | PG-IAM-006 | PG-IAM-006 |
| RS-107 | A public PutObject policy, as `{AWS: *}`                                  | unsafe       | accepted | PG-IAM-006 | PG-IAM-006 |
| RS-108 | A public policy on a bucket that is not protected                         | safe         | accepted | accepted   | accepted   |
| RS-109 | A CloudFront service principal with a Condition                           | safe         | accepted | accepted   | accepted   |
| RS-110 | The secure-transport Deny of CDK's `enforceSSL`                           | safe         | accepted | accepted   | accepted   |
| RS-111 | `Principal: *` GetObject with an `aws:Referer` Condition                  | unsafe       | accepted | PG-IAM-003 | PG-IAM-003 |
| RS-112 | A conditional public statement on another bucket only                     | safe         | accepted | accepted   | accepted   |
| RS-113 | A public `s3:GetBucketLocation` on the protected bucket (bucket ARN only) | safe         | accepted | accepted   | accepted   |
- All eight match the predictions in the end, but in the first run after the extractor change RS-106, RS-107, and RS-111 were accepted. The predictions were not wrong; the implementation had a gap: the plugin continued past every model without roles (the empty-model rule of Requirement 3 of spec `proofgate-brushup`), so these stacks were never evaluated. A model with a public exposure is now evaluated even without a role, and the results match (`tests/bucket-policy-plugin.test.ts`). The predictions file is not edited. It is the same kind of gap as RS-104 of Step 3, this time in the plugin.
- The other Pattern sets and the trial app give the same results as before. The 91 pathfinding.cloud paths contain no bucket-policy path, so the count stays at 78.
- The ground truth of RS-111 assumes that a caller can send any `Referer` header.

## Trial with the current code (2026-11-22)

The same app as the 1.1.1 trial (18 variants) was run with 1.1.2 from npm and with the current code of this repository (packed tarballs). One result differs:

- `apigw` (the REST API logging role gets the managed policy `AmazonAPIGatewayPushToCloudWatchLogs`): `PG-IAM-003` on 1.1.2, accepted now. `cloudWatchRole: false` is no longer needed.
- Four variants were added (paths without PassRole; the expected results were written before the run). On 1.1.2 all four are accepted; on the current code `implicit-code` (`lambda:UpdateFunctionCode` on `*`), `implicit-function-arn` (the Resource is `reader.functionArn`), and `implicit-codebuild` (a CodeBuild project that reads the bucket and `codebuild:StartBuild`) give `PG-IAM-004`, and `implicit-other-function` (the ARN of another function that cannot reach the bucket) is accepted. Of the 22 variants, `apigw` and three of these four differ between 1.1.2 and the current code.
- Of the original 18, the other 17 variants give the same result (`update-config-only` is `PG-IAM-004` since 1.1.2). The `ecs` task role reads the protected bucket but nobody can pass it, so it is accepted.
- The violation text now names the service and the launch action (for example `... can pass role ReaderServiceRole... to lambda.amazonaws.com and launch it (lambda:CreateFunction) ...`).
- Two variants were added on 2026-11-22 (roles that change IAM themselves; the expected results were written before the run). `policy-attach-star` (the deploy role holds `iam:AttachRolePolicy` on `*`) is accepted on 1.1.2 and `PG-IAM-005` on the current code (text: `Deployer92EF8763 can write a policy to its own role (iam:AttachRolePolicy), so it can give itself access to arn:aws:s3:::proofgate-trial-customer-data and every other bucket.`). `policy-writer-allowed` (the same role in `allowedPolicyWriters`) is accepted on both. All 24 variants match the predictions, and the 22 earlier variants are unchanged.

## What the Lean check shows

Lean checks four facts that TypeScript computes (`canPassRole`, `canLaunch`, `targetTrustsService`, `targetCanAccess`; up to 1.1.2 `canControlLambda` and `targetIsLambdaAssumable`). It does not verify the CloudFormation template or the IAM statements. The extractor, the value resolver, and the managed-policy table are trusted code (`docs/ASSUMPTIONS.md`).
