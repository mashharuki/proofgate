# Evidence for the new role-bearing types and actions (Step 1)

Read on 2026-11-30 with `web_fetch` on docs.aws.amazon.com only (two parallel read-only sub-agents in Kiro; their answers were reviewed before use). Content is paraphrased. An action enters `packages/core/src/implicit-actions.ts` only with a row marked "add".

## Actions

| Action | Pages | What they say (paraphrased) | Decision |
| --- | --- | --- | --- |
| `ssm:SendCommand` | https://docs.aws.amazon.com/systems-manager/latest/APIReference/API_SendCommand.html, https://docs.aws.amazon.com/service-authorization/latest/reference/list_awssystemsmanager.html, https://docs.aws.amazon.com/systems-manager/latest/userguide/ssm-agent-restrict-root-level-commands.html | Runs a document's commands on managed nodes named by `InstanceIds` or `Targets`. Resource types: `document` (required), `instance` (`arn:${Partition}:ec2:${Region}:${Account}:instance/${InstanceId}`), `managed-instance`, `bucket`. SSM Agent runs as root (Linux) or SYSTEM (Windows). | add (kind `ec2-instance`, matched on the instance ARN) |
| `ssm:StartSession` | list_awssystemsmanager.html, https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html | Interactive shell on the managed node. Resource types `document`, `instance`, `managed-instance`, `task`. | add (kind `ec2-instance`) |
| `ec2:ModifyInstanceAttribute` | https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_ModifyInstanceAttribute.html, https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/user-data.html, list_amazonec2.html | Can set `UserData` (instance must be stopped). Resource `instance` (required). User data scripts run as root; by default only at the first boot, but Windows (`<persist>`, EC2Launch v2 `frequency: always`) and Linux (cloud-init, re:Post article linked from the page, not read) can run them on every boot. | add (kind `ec2-instance`). Over-approximation: stop and start are not required, and the every-boot form is assumed. |
| `ec2-instance-connect:SendSSHPublicKey` | https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonec2instanceconnect.html, https://docs.aws.amazon.com/ec2-instance-connect/latest/APIReference/API_SendSSHPublicKey.html | Pushes a public key for an OS user, valid for 60 seconds. Resource `instance` (required, EC2 instance ARN). | add (kind `ec2-instance`). Network reachability and the Instance Connect package are not checked (over-approximation). |
| (instance credentials) | https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html | Applications on the instance get the role's temporary credentials from instance metadata. | basis for the four rows above |
| `ec2:CreateLaunchTemplateVersion` | https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/permissions-for-launch-templates.html, list_amazonec2.html | The guide warns that `CreateLaunchTemplateVersion` with `ModifyLaunchTemplate` effectively grants `iam:PassRole`: a fleet that uses `Latest` or `Default` launches without re-checking the user. Resource `launch-template` (`launch-template/${LaunchTemplateId}`). | add (kind `ec2-launch-template`). `ModifyLaunchTemplate` and a scale-out are not required (over-approximation). The "any role" reading of the warning is a ledger row (G-A2), not this step. |
| `ecs:ExecuteCommand` | https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonelasticcontainerservice.html, https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-exec.html, https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html | Shell or commands in a running container, as root. Resource types `cluster` and `task` (`task/${ClusterName}/${TaskId}`), both required. Needs `enableExecuteCommand` on the task or service and `ssmmessages` permissions in the task role. Task role credentials are vended to the containers; on EC2 without a task role the instance role is used. | add (kind `ecs-task`, matched on the task ARN). `enableExecuteCommand`, the `ssmmessages` permissions, and the cluster resource are not required (over-approximation). |
| `sagemaker:CreatePresignedNotebookInstanceUrl` | https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_CreatePresignedNotebookInstanceUrl.html, https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_CreateNotebookInstance.html, list_amazonsagemaker.html | The URL connects to the Jupyter server of the instance. Requests from the instance to AWS use `RoleArn`. Resource `notebook-instance/${NotebookInstanceName}` (required). | add (kind `sagemaker-notebook-instance`) |
| `sagemaker:UpdateNotebookInstance` | https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_UpdateNotebookInstance.html, https://docs.aws.amazon.com/sagemaker/latest/dg/notebook-lifecycle-config.html | Can set `LifecycleConfigName`; the page notes that lifecycle scripts run as root with the execution role, so this permission lets a caller run code with the role. Changing `RoleArn` needs `iam:PassRole`. | add (kind `sagemaker-notebook-instance`). `CreateNotebookInstanceLifecycleConfig`, stop, and start are not required. |
| `apprunner:UpdateService` | https://docs.aws.amazon.com/apprunner/latest/api/API_UpdateService.html, list_awsapprunner.html, https://docs.aws.amazon.com/apprunner/latest/dg/security_iam_service-with-iam.html | Can change the image, the repository, `BuildCommand`, and `StartCommand`. The instance role holds the permissions the code needs when it calls AWS. Resource `service/${ServiceName}/${ServiceId}`. | add (kind `apprunner-service`) |
| `batch:SubmitJob` | https://docs.aws.amazon.com/batch/latest/APIReference/API_SubmitJob.html, API_ContainerOverrides.html, list_awsbatch.html | `containerOverrides.command` (and the ECS and node overrides) replace the command; no override has a role field. The operations table lists no `iam:PassRole` for `SubmitJob`. Resource types: `job`, `job-queue` (required), `job-definition` (`job-definition/${JobDefinitionName}`), `job-definition-revision` (`...:${Revision}`). | add (kind `batch-job-definition`, matched on both job-definition forms). The job queue is not required. |
| `bedrock-agentcore:InvokeCodeInterpreter` | https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/code-interpreter-s3-integration.html, list_amazonbedrockagentcore.html | A custom code interpreter created with an execution role runs code that reaches S3 with that role (the guide's example runs `aws s3 cp` through `executeCommand`). Resources `code-interpreter*` and `code-interpreter-custom*` (`code-interpreter-custom/${CodeInterpreterId}`). `InvokeCodeInterpreter` also authorizes `StartCodeInterpreterSession`. | add (kind `agentcore-code-interpreter`) |
| `bedrock-agentcore:InvokeAgentRuntimeCommand` | https://docs.aws.amazon.com/bedrock-agentcore/latest/APIReference/API_InvokeAgentRuntimeCommand.html, https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-execute-command.html, runtime-permissions.html | Runs a shell command in the agent's container, with access to its credentials. The execution role is the role the runtime assumes to run the agent. Resources `runtime*` and `runtime-endpoint*` (`runtime/${RuntimeId}`). | add (kind `agentcore-runtime`). The pages do not say in one sentence that the command uses the execution role; it follows from the two statements. Over-approximation side. |
| `glue:UpdateDevEndpoint` | https://docs.aws.amazon.com/glue/latest/dg/aws-glue-api-dev-endpoint.html | Can add SSH public keys. The pages say only "the IAM role used in this DevEndpoint"; they do not say that code over SSH uses it. | **not added** (ledger G-B3) |
| `bedrock-agentcore:StartBrowserSession`, `ConnectBrowserAutomationStream` | list_amazonbedrockagentcore.html | `ConnectBrowserAutomationStream` takes no resource type. Whether a browser session acts with the execution role was not read. | **not added** (ledger G-B3) |

## CloudFormation properties

| Type | Role | Name in the ARN | `Ref` | Source |
| --- | --- | --- | --- | --- |
| `AWS::EC2::Instance` | `IamInstanceProfile`: the **name** of an instance profile | instance ID (generated) | instance ID | aws-resource-ec2-instance.html |
| `AWS::IAM::InstanceProfile` | `Roles` (one role per profile, EC2 user guide) | | name; `GetAtt Arn` is `arn:<p>:iam::<acct>:instance-profile/<name>` | aws-resource-iam-instanceprofile.html |
| `AWS::EC2::LaunchTemplate` | `LaunchTemplateData.IamInstanceProfile.Arn` or `.Name` | launch template ID (generated) | launch template ID | aws-resource-ec2-launchtemplate.html, aws-properties-ec2-launchtemplate-iaminstanceprofile.html |
| `AWS::ECS::TaskDefinition` | `TaskRoleArn` (short name or ARN) | task ARN `task/<cluster>/<id>` (not known at synthesis) | task definition ARN | aws-resource-ecs-taskdefinition.html |
| `AWS::SageMaker::NotebookInstance` | `RoleArn` | `NotebookInstanceName` | ARN | aws-resource-sagemaker-notebookinstance.html |
| `AWS::AppRunner::Service` | `InstanceConfiguration.InstanceRoleArn` | `ServiceName`, then `/` and a generated ID | ARN | aws-resource-apprunner-service.html |
| `AWS::Batch::JobDefinition` | `ContainerProperties.JobRoleArn`; also `EcsProperties.TaskProperties[].TaskRoleArn` and `NodeProperties...` | `JobDefinitionName`, optionally `:<revision>` | ARN with revision | aws-resource-batch-jobdefinition.html |
| `AWS::BedrockAgentCore::Runtime` | `RoleArn` (required) | runtime ID (the examples show name plus a generated suffix) | ARN | aws-resource-bedrockagentcore-runtime.html |
| `AWS::BedrockAgentCore::CodeInterpreterCustom` | `ExecutionRoleArn` (optional) | code interpreter ID (same) | ARN | aws-resource-bedrockagentcore-codeinterpretercustom.html |

The AgentCore ID format is shown only by examples, so the name of these two kinds is read as unknown (any run without a colon). That counts more Resource patterns, never fewer.

# Step 2: credentials of IAM users (gap G-C2)

Read on 2026-11-30 with `web_fetch` (docs.aws.amazon.com). Content is paraphrased.

| Action | Pages | What they say | Decision |
| --- | --- | --- | --- |
| `iam:CreateAccessKey` | https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateAccessKey.html, https://docs.aws.amazon.com/service-authorization/latest/reference/list_awsidentityandaccessmanagement.html | Creates an access key ID and secret for the named user (`UserName`); the response returns the secret. Resource type `user` (required). Access level Write. | add, shape `credential-grant` |
| `iam:CreateLoginProfile` | https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateLoginProfile.html, the Service Authorization Reference | Creates a console password for any existing IAM user; the caller chooses the password. Resource type `user` (required). | add |
| `iam:UpdateLoginProfile` | https://docs.aws.amazon.com/IAM/latest/APIReference/API_UpdateLoginProfile.html | "Changes the password ... for the specified IAM user" (the page says the password can be changed for any user). Resource type `user` is the same as for the other two (the Service Authorization Reference lists it next to them; read as `user`). | add |
| resource type `user` | the Service Authorization Reference | ARN `arn:${Partition}:iam::${Account}:user/${UserNameWithPath}`. A user `Path` can hold characters other than a letter, so the part after `user/` is read as any string (a `*` or `?` of the pattern, and the ARN side, may hold a colon). | basis for matching |

## What the pages do not settle

- Which permissions the user has. Users are outside the model (`AWS::IAM::User` is rejected as unsupported today), so a user that the pattern may denote is read as able to reach every protected bucket: an over-approximation that only adds findings, the same reading as a self-grant.
- `iam:AttachUserPolicy`, `iam:PutUserPolicy`, `iam:AddUserToGroup` and the group actions (pathfinding `iam-007`, `iam-008`, `iam-010`, `iam-011`, `iam-013`) are not added. A role is not a user or a group member, so changing the policy of a user does not give the role anything; in the pathfinding model the attacker is a user. They stay in the ledger.
- `iam:CreatePolicyVersion` needs customer managed policies (G-R3).

# Step 3: Cognito guest role (gap G-D2)

Read on 2026-12-03 with `web_fetch` (docs.aws.amazon.com). Content is paraphrased.

| Item | Pages | What they say | Decision |
| --- | --- | --- | --- |
| guest credentials | https://docs.aws.amazon.com/cognito/latest/developerguide/identity-pools.html | Identity pools provide temporary AWS credentials "for users who are guests (unauthenticated)". Guest access "provides a unique identifier and AWS credentials for users who do not authenticate with an identity provider". Each identity type (authenticated or unauthenticated) has an assigned role, and the policy of that role decides what the identity can access. | basis for the rule |
| `AWS::Cognito::IdentityPool` | https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-cognito-identitypool.html | `AllowUnauthenticatedIdentities` (required Boolean) "specifies whether the identity pool supports unauthenticated logins". | read it; an unreadable value counts as allowing |
| `AWS::Cognito::IdentityPoolRoleAttachment` | https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-cognito-identitypoolroleattachment.html | `IdentityPoolId` (the pool ID; `Ref` of a pool gives it), `Roles`: "the key is either authenticated or unauthenticated. The value is the role ARN". `RoleMappings` apply to identity providers (authenticated identities). | read `Roles.unauthenticated` only |

## What the pages do not settle

- Whether the role trust policy would let Cognito assume the role (the guide says the trust policy must name `cognito-identity.amazonaws.com` and be restricted to the pool). The trust policy is not read; the role is read as assumable by the pool (over-approximation).
- Principal tags, session policies, and the pool's classic flow. Not modeled.
- Guest access of the Cognito user pool (hosted UI) is not an identity-pool path and is not read.

# Step 4: public bucket policy of a protected bucket (gap G-D3)

Read on 2026-12-03 with `web_fetch` (docs.aws.amazon.com). Content is paraphrased.

| Item | Pages | What they say | Decision |
| --- | --- | --- | --- |
| `Principal: "*"` | https://docs.aws.amazon.com/AmazonS3/latest/userguide/security_iam_service-with-iam.html, https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html | Setting the wildcard as `Principal` grants access to everyone (anonymous access). "Principal: *" with Allow "allows anyone, even if they're not signed in to AWS". `{"AWS": "*"}` is equivalent for anonymous users and "behaves identically" in access control policies (it also covers any principal of the partition). A wildcard cannot match part of a principal name. | read both forms as public |
| Allow with a Condition | the IAM page above | The IAM page says to restrict a wildcard principal "in the Condition element" and uses `aws:PrincipalArn` as an example. S3 examples use `aws:Referer` (CloudFormation `AWS::S3::BucketPolicy` page). | a conditional public statement that reaches a protected bucket is `PG-IAM-003` |
| `Deny` with `Principal: "*"` | the S3 user guide | The documented use is to block access (for example the secure-transport Deny). | ignored (a Deny can only remove access, so ignoring it only adds findings) |
| `AWS::S3::BucketPolicy` | https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-s3-bucketpolicy.html | Properties `Bucket` and `PolicyDocument`; the statement `Resource` is built with `Fn::Join` and `Ref` of the bucket (the example). | the statement `Resource` is read with the existing resolver |
| other principals | the IAM page | An account (`arn:aws:iam::<id>:root` or the id), a role, a user, a service, a canonical user, or a federated principal is a named principal; it needs the matching permission on the other side for a cross-account caller. | not read in this step (ledger G-D3b) |

## What the pages do not settle

- Block Public Access settings of the bucket or the account. They can make a public statement ineffective; ProofGate does not read them (`AWS::S3::Bucket` `PublicAccessBlockConfiguration` is not read in this step), so a public statement is reported even if Block Public Access would stop it (over-approximation). Ledger G-D3c.
- Access points, Object Lock, ACLs, and CloudFront in front of the bucket.
