# Changelog

All published packages (`@proofgate-cdk/model`, `@proofgate-cdk/extractor`, `@proofgate-cdk/core`, `@proofgate-cdk/cdk-plugin`) share one version.

## Unreleased

Not published to npm. The packages are still at 1.3.2; this section lists what is in `main` after 1.3.2 (spec `proofgate-coverage-expansion`, 2026-11-30 to 2026-12-03, PR #87 to #89 and the work after them). A new rule ID and a larger set of findings make this a minor version (proposal: 1.4.0), but the version number is not changed here.

Upgrade notes: every change only adds findings or rejections; no verdict turns from unsafe to safe. A stack that was accepted can now get `PG-IAM-004`, `PG-IAM-005`, or the new `PG-IAM-006`, or be rejected with `PG-IAM-003`. `Violation.ruleId` of `@proofgate-cdk/model` gains `"PG-IAM-006"`, and `ProofGateValidator.ruleIds` lists four IDs. `StackModel` gains an optional `exposures` field and `ResourceKind` gains eight kinds. The generated Lean module has the same structure, and the Lean sources are unchanged. Against 1.3.2, the 24 trial-app variants and 8 solutions give the same results, the earlier realistic Patterns give the same results (one difference, RS-15, comes from the managed-policy reading of 2026-11-21, not from these changes), and the pathfinding.cloud benchmark goes from 60 to 78 of 91 reported.

### Added: paths without `iam:PassRole` on eight more resource types (`PG-IAM-004`)

A principal that can change an existing resource that already runs as a role reaches whatever the role reaches. The table of changing actions now covers, besides Lambda, CodeBuild, and Step Functions: EC2 instances through their instance profile (`ssm:SendCommand`, `ssm:StartSession`, `ec2:ModifyInstanceAttribute`, `ec2-instance-connect:SendSSHPublicKey`), EC2 launch templates (`ec2:CreateLaunchTemplateVersion`), ECS task definitions (`ecs:ExecuteCommand`), SageMaker notebook instances (`CreatePresignedNotebookInstanceUrl`, `UpdateNotebookInstance`), App Runner (`UpdateService`), Batch job definitions (`SubmitJob`), and Bedrock AgentCore runtimes and custom code interpreters (`InvokeAgentRuntimeCommand`, `InvokeCodeInterpreter`). Twelve actions, each with a documentation row in `.kiro/specs/proofgate-coverage-expansion/data-verification.md`. `glue:UpdateDevEndpoint` and the AgentCore browser actions are not in the table because their pages do not say which role the code uses. A missing task role of an ECS task definition or job role of a Batch job definition is read as a role that cannot be identified (a container on EC2 capacity can reach the instance role). The value resolver is unchanged for these types, so a statement for one instance counts for every instance of the template (more findings).

### Added: credentials of IAM users (`PG-IAM-005`)

A role that holds `iam:CreateAccessKey`, `iam:CreateLoginProfile`, or `iam:UpdateLoginProfile` on a `Resource` that may denote an IAM user ARN is reported, because it can act as that user. Users are not in the template, so the user is read as reaching every protected bucket. `allowedPolicyWriters` allows it. A `*` of a pattern may stand for a colon and a user `Path` may hold one, so even `arn:aws:iam::*:role/ci-*` matches a user ARN (RS-98).

### Added: public principals, the new rule `PG-IAM-006`

- **The guest role of a Cognito identity pool.** The unauthenticated role of an `AWS::Cognito::IdentityPoolRoleAttachment` can be used by anyone on the internet. It is reported when the pool allows guest identities (or the setting cannot be read) and the role reaches a protected bucket. A guest role that cannot be identified is `PG-IAM-003`. `allowedPassRoleTargets` allows a role.
- **A public bucket policy of a protected bucket.** An `Allow` statement of an `AWS::S3::BucketPolicy` with `Principal: "*"` or `{"AWS": "*"}` that reaches a protected bucket is reported, one finding per statement and bucket, with no exemption (a bucket that is public on purpose should not be in `protectedBucketArns`). A statement with a `Condition`, a `NotPrincipal`, or a `Principal` that cannot be read is `PG-IAM-003` when it would reach a protected bucket without its condition. `Deny` statements and `Allow` statements for named principals are not read. A stack with such a statement is checked even without any IAM role.

### Changed: two templates that were accepted are now rejected

A template with no IAM resource but with an identity pool that allows guests and a role attachment was accepted as an empty model; it is now rejected ("No IAM roles were found") because the guest role it names cannot be checked. A stack with a public bucket policy statement is checked instead of being accepted as an empty model or refused for having no role.

### Added: a list of known gaps

`docs/COVERAGE.md` lists the unsafe layouts that ProofGate still misses, the safe ones it rejects, and the protected assets it does not cover, one row per gap with its source, effort, and direction (findings only, or also more accepted templates; the latter need the user's approval). Out of scope on purpose: public function URLs (G-D1) and launch-template versions as a hidden `iam:PassRole` (G-A2).

### Evidence

- Predictions were committed before the rule code for every step. 29 new realistic Patterns (RS-85 to RS-113; 113 in all, 84 in 1.3.2) match them, with the differences recorded: RS-98 (a wrong prediction of ours, a user `Path` may hold a colon), and RS-104, RS-106, RS-107, RS-111 (gaps of our implementation, found by the predictions and fixed before the merge).
- Each new rule has a stream of generated models on its own random seed (oracle, evaluator, and Lean agree); a temporary mutation of the evaluator made each stream fail.
- pathfinding.cloud: 78 of 91 paths reported (60 in 1.3.2): 64 `PG-IAM-004` and 14 `PG-IAM-005`. 13 are accepted: the paths of the browser and the Glue dev endpoint, CloudFormation, CodeDeploy, role chains, and the user and group policy actions (a role gains nothing from those).
- Lean is unchanged. The rows of the new shapes reuse the Boolean rows of `PolicyWritePath`, so for them Lean checks Booleans that TypeScript computes, like `PG-IAM-005`.
## 1.3.2 - 2026-11-29

Upgrade notes: one verdict change, in one direction. A template whose `Resource` uses `Fn::Select` of a literal list or of a `Fn::Split` was `PG-IAM-003` before and is now read, so it can be accepted or can get `PG-IAM-004` and `PG-IAM-005` findings that were hidden behind the rejection. Nothing that was reported before is dropped. No change to the API or to the Lean project.

### Fixed: a stack with a Step Functions `EcsRunTask` was rejected as a whole

The scale evaluation of 2026-11-29 (a fictional app, 27 variants) found that a standard `EcsRunTask` made all of them `PG-IAM-003`. CDK writes the Resource of `ecs:RunTask` as a `Fn::Join` of `Fn::Select` of `Fn::Split` of `Ref` of the task definition, and the resolver did not read `Fn::Select`. The whole template was rejected, so the other findings of the same stack (`PG-IAM-004`, `PG-IAM-005`) were never reported. `Fn::Select` of a literal list, and of a `Fn::Split`, is now read: a known value is split exactly; the ARN of a task definition (`Ref` of `AWS::ECS::TaskDefinition`) is split with its unknown parts kept as `*`, so the Resource becomes `arn:<partition>:ecs:*:*:task-definition/*:*`; a part of any other unknown value is read as `*` (a larger set: it can only add findings). A parameter, an index out of range, an empty delimiter, and a `Fn::Split` without a `Fn::Select` are still rejected. This accepts templates that were rejected before, and can add findings in them. It changes no verdict of the 84 Patterns, the 24 trial variants, or the 8 reference solutions of trial Part 2.

### Changed: the message of an unreadable Action or Resource says which and what

The text "Action and Resource must be literal strings or arrays of strings" ended with the hint "Action must be literal." even when the Resource was the problem. The hint is now followed by a sentence such as "In this statement, Resource uses Fn::ImportValue, which is not read." or "In this statement, Action is not a literal string." The reason and the verdict are unchanged.

## 1.3.1 - 2026-11-29

Upgrade notes: no verdict changes. Two optional fields are added to `ProofGateValidatorProps` (`leanKernelTimeoutSeconds`, `leanNativeTimeoutSeconds`), and `generateLean` takes an optional third argument. A stack with many roles that can pass each other is now checked with `native_decide` (the method is shown), and a Lean run that exceeds its time limit is `PG-IAM-003`.

### Fixed: a stack with many roles could keep `cdk synth` waiting for ever

In 1.3.0 the kernel check of `findings` became very slow when many roles can pass the role of another role. Measured with synthetic stacks in which every role can pass one other role and holds `lambda:CreateFunction`: 8 to 11 s for 10 roles, 14 s for 20, 28 s for 25, 189 s for 40, and not finished after 900 s for 50 (1.2.0 needed under 1 s up to 20 roles, and reported `PG-IAM-003` from 50 roles because Lean could not read the module). The plugin had no time limit, so `cdk synth` did not end, and the Lean process kept running after the plugin stopped waiting. The largest real stacks (the 84 Patterns and the trial app) have 2 to 4 roles and were not affected.

- A Lean run has a time limit: 60 s for the kernel check and 300 s for a check with `native_decide` (`leanKernelTimeoutSeconds`, `leanNativeTimeoutSeconds`). When the kernel check exceeds its limit, the process is stopped, the module is written again with `native_decide`, and checked; the output says that the kernel check exceeded its limit. When that check does not finish either, the stack is rejected with `PG-IAM-003` and the message says so. The plugin now starts `lean` itself (it reads the Lake environment with `lake env printenv`) so that the time limit stops the compiler; stopping `lake` alone left `lean` running.
- A stack with more than 24 pairs of roles in which one can pass the other (`iam:PassRole` reaching the role, the principal is not the target, the target is not in `allowedPassRoleTargets`) uses `native_decide` from the start, without waiting for the limit. The limit of 24 comes from the measurements above: 50 roles take 3.6 s and 100 roles 18 s through the plugin. The Lean compiler is trusted for such a stack, and the method is shown in the terminal and in the report, as for a wildcard in a service prefix.
- The generated module raises Lean's recursion limit (`set_option maxRecDepth 100000`). Without it Lean could not read a module with about 50 roles (the rows of the two Boolean shapes have one row per pair of roles), which was already so in 1.2.0. A stack with 100 roles is now checked. The limit changes nothing that is checked.
- The `native_decide` check is the same theorem as the kernel check: `generatedFindings`. Only the way Lean evaluates it differs.

## 1.3.0 - 2026-11-28

Upgrade notes: no verdict changes. Against 1.2.1, all seven sets of realistic Patterns give the same output, the 24 trial variants the same results, and the pathfinding.cloud benchmark the same 60 of 91. The generated Lean module and the plugin output change (below), and `@proofgate-cdk/core` exports one new function, `leanExpectedFindings`. A gated `cdk synth` takes about 3 s longer for a stack that has a `PG-IAM-004` path (the demo: 2.3 s to 5.4 s).

### Changed: Lean computes the `PG-IAM-004` findings of the `iam:PassRole` shape itself

Up to 1.2.1, TypeScript computed four Booleans per candidate path and Lean took their conjunction. Now the generated module holds the model (roles, statements, trusted services, protected buckets, `allowedPassRoleTargets`), and Lean computes the findings from it with `findings` (`ProofGate/Eval.lean`). The main theorem `findings_iff` proves, for every model, that `findings` equals a rule written over AWS request strings (`EscalatesTo`, `ProofGate/Spec.lean`); `intersect_iff` and `globMatch_iff` (`ProofGate/Glob.lean`) connect the matching to the strings. For each stack, Lean's kernel checks that its list equals the list of the TypeScript evaluator: a safe stack gets `generatedStackIsSafe`, an unsafe one gets `generatedFindings` and `generatedStackIsUnsafe`. The check is `decide +kernel`, so Lean's compiler is no longer trusted, except for a template with an Allow action pattern that has a wildcard in its service part (for example `lambda*:create*`), which uses `native_decide`. The plugin writes the method of each certificate to standard error and to the CDK report (`metadata`, key `proofgate.lean.method`). If the two lists differ, or the check does not finish, the stack is rejected with `PG-IAM-003` and the message shows both lists. The two other shapes (paths without `iam:PassRole`, and `PG-IAM-005`) keep their Boolean rows, and Lean takes their conjunction; their theorems now state the TypeScript verdict (`generatedImplicitVerdict`, `generatedPolicyWriteVerdict`) and use the kernel.

### Added: the specification is tested without the algorithm

A second Lean library, `ProofGateChecks`, is built by `lake build` (the plugin builds only `lake build ProofGate`, about 10 s cold): counterexample theorems for the old S3 check (before 1.0) and the 1.2.0 PassRole check, witnesses that prove the rule from concrete strings for RS-03, the demo, and the three F1 Resources, five safe layouts, and the 58 observations of the real IAM engine and 13 PassRole rows as theorems (written by `scripts/lean-observations.mjs`). The rows where the model reads a case-sensitive, literal-account, or bare-name Resource the other way are named `_deviation` and are all on the over-approximating side. All theorems use only Lean's standard axioms (a test checks).

### Changed: a protected ARN with a wildcard mixed with ARNs without one, and a `_generated_` Resource

In that combination the Lean model cannot be written (the evaluator reads `_generated_<ID>` as `*` for bucket access only, for the protected ARNs that have a wildcard), and the stack is rejected with `PG-IAM-003`. No Pattern or test has this combination. With every protected ARN holding a wildcard, the model carries a separate statement list for bucket access (`Role.reach`), and the result is unchanged.

### Docs

`docs/PROOFS.md` is rewritten (Japanese and English): the theorems, the certificate and its method, and a table of what is trusted before and after.

## 1.2.1 - 2026-11-28

### Fixed: `iam:PassRole` Resources without the literal `:role/` were never counted

Up to 1.2.0, an `iam:PassRole` Resource counted only if it contained the substring `:role/`. Resources such as `arn:aws:iam::123456789012:*`, `arn:aws:iam::*:*`, `arn:aws:iam::*:role*`, `arn:aws:iam:*role/x`, `arn:aws:*`, and `arn:*` were never reported, although the real IAM engine allows them to pass a role (observations P10, P11, P14 of `iam:SimulateCustomPolicy`, 2026-11-21). A `PG-IAM-004` path through such a Resource was missed. The Resource is now read as a pattern that may denote the role's ARN, by intersection; the partition, region, and account are read as runs without a colon, as in every real ARN. This adds findings. It found no new finding in the 84 realistic Patterns, the 91 pathfinding.cloud paths, or the 24 trial variants, which use `role/` Resources. One reading is narrower than before: a Resource whose account part holds a colon (for example `arn:aws:iam::1:2:role/x`) no longer counts, because no real role ARN can match it (roles with a path other than `/` are rejected); the user approved this on 2026-11-27. The independent test oracle had the same blind spot and was fixed first. The defect was found while the rule was written over request strings in Lean (spec `proofgate-lean-evaluator`).

## 1.2.0 - 2026-11-23

Upgrade notes: `Violation.ruleId` can now be `"PG-IAM-005"`, and code that handles only `"PG-IAM-004"` should handle it too. `ProofGateConfig` has the new optional `allowedPolicyWriters`, and the model has the optional `resources`. Templates that 1.1.2 accepted can now be rejected (`PG-IAM-004`, `PG-IAM-005`), because every change below adds findings, except the four that read more templates: role-less templates, `Fn::Sub`, the managed policies, and non-service trust principals.

### Fixed: the CDK report shows the real version and every rule ID

The plugin reported the fixed version string `1.1.2` and listed only `PG-IAM-003` and `PG-IAM-004` as its rule IDs. It now reads its version from its own `package.json` and lists `PG-IAM-005` too.

### Added: roles that change IAM themselves (`PG-IAM-005`)

A new rule ID, `PG-IAM-005`, reports a role that can change IAM itself and so give itself access to a protected bucket later. Three shapes are checked: a self-grant (`iam:PutRolePolicy` or `iam:AttachRolePolicy` on a Resource that may denote the role's own ARN), a take-over (`iam:UpdateAssumeRolePolicy` on another role that reaches a protected bucket), and a creation grant (`iam:CreateRole` with a grant action whose role-ARN Resources intersect; the Unit 42 shape of 2024). A self-grant is reported even if the role reaches no bucket today, and an administrator role (`Action: "*"` on `*`) is reported. The new config field `allowedPolicyWriters` (Logical IDs) allows a role that writes IAM on purpose; `allowedPassRoleTargets` also excludes the target of a take-over. Public type changes (minor version): `Violation.ruleId` is `"PG-IAM-004" | "PG-IAM-005"`, and `ProofGateConfig` has the optional `allowedPolicyWriters`. Code that compares `ruleId` with `"PG-IAM-004"` only should handle the new value. Lean checks a third list, `PolicyWritePath`, with a third theorem; the first two lists are unchanged. The change can only add findings. Pathfinding.cloud benchmark: 60 of 91 paths are reported (52 before); the eight new ones are iam-005, iam-009, iam-012, iam-014, iam-017, iam-019, iam-020, iam-021.

### Changed: a trust principal that is not a service is read when it is written with an intrinsic

A trust-policy principal of type `AWS` or `Federated` that is written with `Fn::Join`, `Fn::Sub`, `Fn::GetAtt`, or pseudo-parameters is now ignored like a literal one (the extractor reads only the services that can assume the role). CDK writes `AccountPrincipal` this way, so a CodePipeline role, for example, was rejected with `PG-IAM-003` ("Trust principals must contain literal strings"). A value that cannot be read (a parameter, an import, `Fn::If`) and a `Service` principal that is not literal are still rejected. This accepts more templates; it does not hide a path that was seen before, because non-service principals were never modeled (role chains are a documented limit).

### Added: four more AWS managed policies are read

`AmazonSSMManagedInstanceCore` (v2), `AWSGlueServiceRole` (v5), `AWSBackupServiceRolePolicyForBackup` (v30), and `AWSBackupServiceRolePolicyForRestores` (v36) are read from `ManagedPolicyArns`, so a role that has one of them is no longer rejected with `PG-IAM-003`. The statements are copied one by one from the AWS documentation (read 2026-11-22); the `Condition` of an Allow statement is not copied, which only adds findings. Two of them matter for the result: the Glue policy allows S3 object actions on `arn:aws:s3:::*/*aws-glue-*/*` (a key that contains `aws-glue-` in any bucket), so a role that holds it counts as reaching a protected bucket; the Backup restore policy holds `iam:PassRole` and launch actions, so it can be part of a `PG-IAM-004` path. Any other managed policy, including `AWS_ConfigRole` (3775 actions, not read yet), is still rejected.

### Added: paths without `iam:PassRole`

A principal that can change a resource that already runs as a role (a Lambda function, a CodeBuild project, a Step Functions state machine) runs code of its choice as that role, with no `iam:PassRole`. This is the shape of the Lambda code injection in the Sysdig report of 2025-11-28. `PG-IAM-004` now also reports this path: the principal holds `lambda:UpdateFunctionCode`, `lambda:UpdateFunctionConfiguration`, `codebuild:StartBuild`, `codebuild:StartBuildBatch`, or `states:UpdateStateMachine` on a resource that may denote the resource, and the role of the resource reaches a protected bucket. The violation names the resource and the action. A resource whose role cannot be identified (a parameter, an import) that a principal can change is rejected with `PG-IAM-003`. `allowedPassRoleTargets` also allows these paths. The extractor reads the role of these three resource types, and reads `Ref` and `Fn::GetAtt Arn` of them exactly instead of `*`. The model gets an optional `resources` field and the violation an optional `resourceLogicalId` (minor version). Lean checks a second list, `ImplicitPath`, and the fields of the first are unchanged. The change can only add findings. Pathfinding.cloud benchmark: 52 of 91 paths are reported (46 before); the six new ones are lambda-003, lambda-004, lambda-005, codebuild-002, codebuild-003, stepfunctions-002.

### Fixed: roles that trust another service than the launch table says

The launch table maps an action to the service that receives the role (`iam:PassedToService` of the AWS Service Reference). A role that is passed to a service can trust another principal. The pathfinding.cloud benchmark showed two cases. A GameLift fleet instance role is assumed by EC2 instances (trust `ec2.amazonaws.com`), but the table says `gamelift.amazonaws.com`, so `iam:PassRole` with `gamelift:CreateFleet` was missed. An App Runner instance role trusts `tasks.apprunner.amazonaws.com` and the access role `build.apprunner.amazonaws.com`, but the table says `bullet.amazonaws.com`, so the path was only rejected with `PG-IAM-003`. A reviewed list of such additions (`packages/core/src/launch-supplements.ts`, one source per entry) now adds those trusted services for `gamelift:CreateFleet`, `apprunner:CreateService`, and `apprunner:UpdateService`. The change can only add findings (checked against the previous `main`: no finding lost). More entries are added only after the documentation confirms them.

### Fixed: paths through launch services other than Lambda

Up to 1.1.2 only Lambda counted: a principal that could pass a role to ECS (`ecs:RunTask`), EC2 (`ec2:RunInstances`), CodeBuild, CloudFormation, Step Functions, Glue, or another service was not checked, so those paths were missed. Now every launch action of a table generated from the AWS Service Reference (879 actions of operations that authorize `iam:PassRole`) counts, together with a target role that trusts the service the action passes the role to. A regional service principal (`states.us-east-1.amazonaws.com`) is read as the global one. `AWS::IAM::InstanceProfile` is read instead of rejected. A passable role that reaches a protected bucket and trusts a service that is in no value of the table is rejected with `PG-IAM-003`. The violation text names the service and the launch action. The Lean fields `canControlLambda` and `targetIsLambdaAssumable` are renamed `canLaunch` and `targetTrustsService`, and a `service` field is added. The change can only add findings (checked against 1.1.2 over 3038 inputs: no finding lost).

### Added: `Fn::Sub` and two managed policies

`Resource` and `ManagedPolicyArns` now read the string form of `Fn::Sub` (no variable map): `${Name}` like `Ref`, `${Id.Attr}` like `Fn::GetAtt`, `${!Text}` as the literal `${Text}`. CDK writes `Fn::Sub` in the bootstrap asset bucket statement and in the `ManagedPolicyArns` of the `autoDeleteObjects` provider role, so those stacks were rejected before. Unknown names, parameters, a variable map, and an IAM policy variable still reject with `PG-IAM-003`. Two managed policies are added to the checked table: `AWSLambdaVPCAccessExecutionRole` (v3) and `AmazonAPIGatewayPushToCloudWatchLogs` (v1). Any other managed policy stays rejected. Neither policy touches S3 or `iam:PassRole`.

### Changed: a template without IAM resources is accepted

A template with no resource whose type starts with `AWS::IAM::` (a stack with only a Cognito user pool or a CloudFront distribution, for example) used to be rejected with `PG-IAM-003` ("No IAM roles were found; refusing a vacuous proof"). It is now accepted: there is no IAM principal to check, so neither the evaluator nor Lean runs and nothing is reported. This is permissive, and it does not mean "proved safe". A template that cannot be called free of IAM stays rejected: it contains a nested stack, a `Transform`, an `Fn::Transform`, an `AWS::Serverless::` resource, or an entry that cannot be read, or it has IAM resources without a role or without a readable statement. See `docs/SUPPORTED_IAM.md`.

### Fixed: more S3 actions count as access to a protected bucket

Up to 1.1.2 only `s3:GetObject`, `s3:PutObject`, and `s3:DeleteObject` counted as access. A role with only `s3:GetObjectVersion`, `s3:DeleteObjectVersion`, `s3:PutObjectAcl`, `s3:ReplicateObject`, or `s3:PutBucketPolicy` on the protected bucket was reported as having no access, so a path through it was missed. Now the 44 actions that take the S3 `object` resource count on the objects of the bucket, and 7 bucket actions count on the bucket ARN itself: the five "permissions management" actions (`PutBucketPolicy`, `DeleteBucketPolicy`, `PutBucketAcl`, `PutBucketOwnershipControls`, `PutBucketPublicAccessBlock`), `PutReplicationConfiguration`, and `PutLifecycleConfiguration`. The tables are generated from the AWS Service Reference (see `docs/ASSUMPTIONS.md`). The change can only add findings: a template that was accepted may now report `PG-IAM-004` (checked against 1.1.2 over 3038 inputs: no finding lost).

## 1.1.2 - 2026-11-20

### Fixed: a configuration update alone is Lambda control

Up to 1.1.1, taking over an existing Lambda function counted only with both `lambda:UpdateFunctionConfiguration` and `lambda:UpdateFunctionCode`. But `UpdateFunctionConfiguration` alone can change the execution role (`Role`) and the layers (`Layers`, also from other accounts), so together with `iam:PassRole` it can run code as the passed role. It now counts on its own. `lambda:UpdateFunctionCode` alone still does not (it cannot change the role). Found in a trial of 1.1.1 from npm. The change can only add findings: a template that was accepted may now report `PG-IAM-004` (checked against 1.1.1 over 3034 inputs: no finding lost).

## 1.1.1 - 2026-11-20

### Fixed: the hint of an unsupported-syntax message now starts a new sentence

In 1.1.0 the hint was appended directly after the reason, for example `... in the first vertical slice Hint: ...`. The description now reads `<reason>. Hint: <hint>`. The `fix` text keeps `Hint:` because its sentence already ends with a period. The reason text and every verdict are unchanged. Tools that split the description on `Hint:` should split on `. Hint: `.

## 1.1.0 - 2026-11-20

The version is 1.1.0 because ProofGate reads more CDK templates than 1.0.1. The changes below can only add findings or make rejected templates readable; no finding of 1.0.1 disappears.

### Fixed: a role without `RoleName` was never a `iam:PassRole` target for a wildcard

A role with no `RoleName` (the default in CDK) was not found as the target of a `iam:PassRole` Resource such as `arn:aws:iam::*:role/*` or `role/MyStack-*`. Only `*` matched, through the logical ID. A privilege-escalation path through such a role was missed. The role is now read as the opaque name `_generated_<LogicalId>`: a Resource with `*` or `?` in the role-name part matches, and a literal matches only that opaque name. The change can only add findings; a template that was accepted before may now report `PG-IAM-004`. See `docs/SUPPORTED_IAM.md` and `docs/ASSUMPTIONS.md`.

### Changed: more CDK templates are read

ProofGate now reads three forms that CDK writes for ordinary constructs. Before, each of them made the template `PG-IAM-003`. Anything else stays `PG-IAM-003`.

- `Resource` values built with `Fn::Join`, the pseudo-parameters `AWS::Partition` (expanded to `aws`, `aws-cn`, `aws-us-gov`), `AWS::Region`, `AWS::AccountId`, `AWS::URLSuffix` (read as `*`), and `Ref` and `Fn::GetAtt` of resources in the same template. An unnamed bucket or role is read as the opaque name `_generated_<LogicalId>`.
- The managed policy `AWSLambdaBasicExecutionRole` in `ManagedPolicyArns` (no other managed policy).
- A `Condition` object on an `Allow` statement of a trust policy is read as absent.

Unknown parts of an `Allow` are read larger, never smaller, so a template that was rejected may now be accepted or report `PG-IAM-004`, and no `PG-IAM-004` of 1.0.1 disappears (checked against 1.0.1 over 3034 inputs). Assumption: the protected bucket is not an unnamed bucket of the same template (see `docs/ASSUMPTIONS.md`). On the 14 real-stack Patterns, RS-05 to RS-09 are now accepted and RS-10 and RS-11 report `PG-IAM-004`.

## 1.0.1 - 2026-11-18

Not published to npm. (Correction, 2026-11-21: this entry first said that 1.0.1 was the first version published to npm. The publish attempt failed and was not repeated; the first version on npm is 1.1.0.) There is no change in behavior or in the code compared with 1.0.0; the packages were renamed.

### Package names

The packages use the npm scope `@proofgate-cdk`: `@proofgate-cdk/model`, `@proofgate-cdk/extractor`, `@proofgate-cdk/core`, and `@proofgate-cdk/cdk-plugin`. Import paths use the new scope.

The tag and GitHub release `v1.0.0` are a source release only. At that tag the packages were still named `@proofgate/*`, a scope that was never published. The behavior changes listed under 1.0.0 are all included in 1.0.1. Use 1.1.0 or later from npm.

## 1.0.0 - 2026-11-18

Source release only (tag `v1.0.0`). The packages were named `@proofgate/*` at that tag and were not published to npm. See 1.0.1 and 1.1.0.

First stable release. The version is 1.0.0 because this release changes what ProofGate accepts and rejects. Read "Upgrade notes" before updating.

### Changed: more templates are rejected or reported

- **IAM policy variables in `Resource` are rejected with `PG-IAM-003`.** A Statement whose `Resource` string contains a policy variable such as `${aws:username}` is reported as unsupported, with the location of that `Resource`, and no model is produced. Before, the variable was read as plain text, which could hide access that the variable expands to at run time. The variables are not evaluated. This also applies to Deny statements and to statements about unrelated buckets. A `Resource` that is already an unsupported CloudFormation intrinsic keeps its existing findings.
- **Access to part of a protected bucket now counts (`PG-IAM-004`).** A grant on a prefix (`bucket/reports/*`), on one object, or through a bucket wildcard that can match the protected bucket is now access to the protected bucket. Before, only a `Resource` that matched `bucket/*` as a whole counted, so such grants were missed. A bucket-level ARN alone, and a different bucket, still do not count.
- **`?` is a single-character wildcard** in `Action` and `Resource` patterns, as in AWS. Before, `?` was read as a literal character, so a policy written with `?` could be missed.

All three changes only add findings or rejections. A comparison of the old and new evaluator over 18,014 inputs found no input that lost a finding, and the output for the two demo apps is unchanged.

### Added

- Generated tests (`tests/pbt/`, not published): an independent oracle, a seeded generator, a batched Lean runner, a shrinker, regression cases, and a self-check with deliberately broken components. See `tests/pbt/README.md`.
- `pnpm pack:check` rejects test-only files and anything other than `package.json`, `README.md`, `LICENSE`, `dist/`, and `lean/` in the published tarballs.

### Not changed

- Rule IDs (`PG-IAM-003`, `PG-IAM-004`), the validator API, the configuration, the Lean toolchain, and the supported Node.js version (26 or later).
- What the Lean check proves. It checks four facts that TypeScript computes for each candidate path. It does not verify the CloudFormation template or the IAM statements.

### Upgrade notes

- If `pnpm cdk synth` now fails with `PG-IAM-003` and the message "IAM policy variables in Resource are not supported", the stack uses a policy variable in a `Resource`. There is no setting to allow it. Write the `Resource` without the variable (for example, a fixed ARN) or do not enable ProofGate for that stack.
- If a stack that passed before now fails with `PG-IAM-004`, check for a grant on a prefix or an object of a protected bucket. It was missed before and is access to that bucket.

## 1.0.1 - 2026-11-18（日本語）

npmに公開する最初のバージョンです。1.0.0からコードと挙動の変更はなく、パッケージ名を変更しました。

### パッケージ名

パッケージはnpmのスコープ`@proofgate-cdk`で公開します: `@proofgate-cdk/model`、`@proofgate-cdk/extractor`、`@proofgate-cdk/core`、`@proofgate-cdk/cdk-plugin`。importのパスも新しいスコープです。

タグとGitHub Releaseの`v1.0.0`は、ソースのみのリリースです。このタグの時点では、パッケージ名は`@proofgate/*`で、このスコープは公開されていません。npmに公開した最初のバージョンは1.0.1です。`v1.0.0`ではなく1.0.1を使ってください。1.0.0に記載した挙動の変更は、すべて含まれます。

## 1.0.0 - 2026-11-18（日本語）

ソースのみのリリースです（タグ`v1.0.0`）。このタグの時点のパッケージ名は`@proofgate/*`で、npmには公開していません。1.0.1を参照してください。

初の安定版です。受理・拒否の範囲が変わるため、バージョンを1.0.0にしました。更新前に「更新時の注意」を確認してください。

### 変更: より多くのテンプレートを拒否・検出します

- **`Resource`に含まれるIAMポリシー変数を`PG-IAM-003`で拒否します。** `${aws:username}`のようなポリシー変数を含む`Resource`は、未対応として報告し、モデルを作りません。以前は変数を単なる文字列として読んでいたため、実行時に展開される権限を見逃す可能性がありました。変数は評価しません。Denyの文や、保護対象と無関係なバケットへの文も対象です。すでにCloudFormationのintrinsicで未対応になっている`Resource`は、従来のfindingのままです。
- **保護対象バケットの一部へのアクセスも検出します（`PG-IAM-004`）。** プレフィックス（`bucket/reports/*`）、単一オブジェクト、保護対象バケットに一致しうるバケットワイルドカードへの許可は、保護対象バケットへのアクセスとみなします。以前は`bucket/*`全体に一致する`Resource`だけを数えていたため、見逃していました。バケットレベルのARNだけの場合や、別のバケットは、従来どおり対象外です。
- **`?`を任意の1文字として扱います。** `Action`と`Resource`のパターンで、AWSと同じ扱いにしました。以前は`?`を文字そのものとして読んでいたため、`?`を使ったポリシーを見逃す可能性がありました。

3つの変更は、検出または拒否を増やす方向だけです。旧版と新版を18,014件の入力で比較し、検出が消えた入力はなく、2つのデモアプリの出力も変わりませんでした。

### 追加

- 生成テスト（`tests/pbt/`、公開されません）: 独立したオラクル、seed固定のジェネレータ、Leanのバッチ実行、縮小器、回帰ケース、意図的に壊した部品による自己検査。詳細は`tests/pbt/README.md`（英語）を参照してください。
- `pnpm pack:check`が、公開tarballに入る`package.json`、`README.md`、`LICENSE`、`dist/`、`lean/`以外のファイルと、テスト専用ファイルを拒否します。

### 変更なし

- ルールID（`PG-IAM-003`、`PG-IAM-004`）、Validator API、設定、Leanツールチェーン、対応Node.js（26以降）。
- Lean検査が証明する範囲。Leanは、TypeScriptが候補経路ごとに計算した4つの事実を検査します。CloudFormationテンプレートやIAMステートメントそのものは検証しません。

### 更新時の注意

- `cdk synth`が`PG-IAM-003`（"IAM policy variables in Resource are not supported"）で失敗する場合、そのスタックは`Resource`にポリシー変数を使っています。許可する設定はありません。変数を使わない`Resource`（固定のARNなど）に書き換えるか、そのスタックではProofGateを有効にしないでください。
- 以前は通っていたスタックが`PG-IAM-004`で失敗する場合、保護対象バケットのプレフィックスやオブジェクトへの許可がないか確認してください。以前は見逃されていた、そのバケットへのアクセスです。
