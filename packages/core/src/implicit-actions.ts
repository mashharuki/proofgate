/**
 * `iam:PassRole`の要らない経路の、起動アクションの表です（spec proofgate-implicit-role-paths, 設計4）。手書きです。
 * 主体がこのアクションでリソースを変えられると、そのリソースがすでに引き受けているロールの権限で、呼び出し側が選んだコードが動きます。
 * 項目は、AWSのドキュメントを読んで確認したものだけです（出典と日付は`.kiro/specs/proofgate-implicit-role-paths/data-verification.md`）。
 * 動かす2つ目の操作（呼び出し、トリガー、`StartExecution`）は要求しません。指摘が増える方向の読み方です。
 *
 * Hand-written table of the actions that change an existing resource that already runs as a role, so that code chosen by
 * the caller runs as that role without `iam:PassRole`. Only actions whose documentation was read are listed; the evidence
 * is in `data-verification.md` of the spec. The second operation that runs the new code is not required (over-approximation).
 */
import type { ResourceKind } from "@proofgate-cdk/model";
export interface ImplicitAction {
  /** 小文字のアクション名です。 */
  readonly action: string;
  readonly kind: ResourceKind;
  /** 呼び出し側が選ぶものです。 */
  readonly behavior: string;
  readonly source: string;
  readonly checked: string;
}
export const IMPLICIT_ACTIONS: readonly ImplicitAction[] = [
  {
    action: "lambda:updatefunctioncode",
    kind: "lambda-function",
    behavior: "the code package that runs as the execution role",
    source: "https://docs.aws.amazon.com/lambda/latest/api/API_UpdateFunctionCode.html",
    checked: "2026-11-22",
  },
  {
    action: "lambda:updatefunctionconfiguration",
    kind: "lambda-function",
    behavior: "layers and ImageConfig, which run code in the function",
    source: "https://docs.aws.amazon.com/lambda/latest/api/API_UpdateFunctionConfiguration.html",
    checked: "2026-11-21",
  },
  {
    action: "codebuild:startbuild",
    kind: "codebuild-project",
    behavior: "buildspecOverride",
    source: "https://docs.aws.amazon.com/codebuild/latest/APIReference/API_StartBuild.html",
    checked: "2026-11-22",
  },
  {
    action: "codebuild:startbuildbatch",
    kind: "codebuild-project",
    behavior: "buildspecOverride",
    source: "https://docs.aws.amazon.com/codebuild/latest/APIReference/API_StartBuildBatch.html",
    checked: "2026-11-22",
  },
  {
    action: "states:updatestatemachine",
    kind: "stepfunctions-state-machine",
    behavior: "definition without roleArn",
    source:
      "https://docs.aws.amazon.com/step-functions/latest/apireference/API_UpdateStateMachine.html",
    checked: "2026-11-22",
  },
  // spec proofgate-coverage-expansion, Step 1。出典は`.kiro/specs/proofgate-coverage-expansion/data-verification.md`です。
  // Evidence for the entries below: data-verification.md of spec proofgate-coverage-expansion (read 2026-11-30).
  {
    action: "ssm:sendcommand",
    kind: "ec2-instance",
    behavior: "commands that run as root on the instance, which holds the instance-profile role",
    source: "https://docs.aws.amazon.com/systems-manager/latest/APIReference/API_SendCommand.html",
    checked: "2026-11-30",
  },
  {
    action: "ssm:startsession",
    kind: "ec2-instance",
    behavior: "an interactive shell on the instance",
    source: "https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html",
    checked: "2026-11-30",
  },
  {
    action: "ec2:modifyinstanceattribute",
    kind: "ec2-instance",
    behavior: "the user data, which runs as root when the instance starts",
    source:
      "https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_ModifyInstanceAttribute.html",
    checked: "2026-11-30",
  },
  {
    action: "ec2-instance-connect:sendsshpublickey",
    kind: "ec2-instance",
    behavior: "an SSH key for an OS user of the instance (60 seconds)",
    source:
      "https://docs.aws.amazon.com/ec2-instance-connect/latest/APIReference/API_SendSSHPublicKey.html",
    checked: "2026-11-30",
  },
  {
    action: "ec2:createlaunchtemplateversion",
    kind: "ec2-launch-template",
    behavior: "a new version with its own user data, launched with the template's instance profile",
    source:
      "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/permissions-for-launch-templates.html",
    checked: "2026-11-30",
  },
  {
    action: "ecs:executecommand",
    kind: "ecs-task",
    behavior: "a shell in a running container, which holds the task role credentials",
    source: "https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-exec.html",
    checked: "2026-11-30",
  },
  {
    action: "sagemaker:createpresignednotebookinstanceurl",
    kind: "sagemaker-notebook-instance",
    behavior: "access to the Jupyter server of the notebook instance",
    source:
      "https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_CreatePresignedNotebookInstanceUrl.html",
    checked: "2026-11-30",
  },
  {
    action: "sagemaker:updatenotebookinstance",
    kind: "sagemaker-notebook-instance",
    behavior: "a lifecycle configuration, whose script runs as root with the execution role",
    source:
      "https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_UpdateNotebookInstance.html",
    checked: "2026-11-30",
  },
  {
    action: "apprunner:updateservice",
    kind: "apprunner-service",
    behavior: "the image, the source, and the start command that run as the instance role",
    source: "https://docs.aws.amazon.com/apprunner/latest/api/API_UpdateService.html",
    checked: "2026-11-30",
  },
  {
    action: "batch:submitjob",
    kind: "batch-job-definition",
    behavior: "containerOverrides.command, which runs as the job role",
    source: "https://docs.aws.amazon.com/batch/latest/APIReference/API_SubmitJob.html",
    checked: "2026-11-30",
  },
  {
    action: "bedrock-agentcore:invokeagentruntimecommand",
    kind: "agentcore-runtime",
    behavior: "a shell command in the agent's container, with its credentials",
    source:
      "https://docs.aws.amazon.com/bedrock-agentcore/latest/APIReference/API_InvokeAgentRuntimeCommand.html",
    checked: "2026-11-30",
  },
  {
    action: "bedrock-agentcore:invokecodeinterpreter",
    kind: "agentcore-code-interpreter",
    behavior: "code that runs with the execution role of the custom code interpreter",
    source:
      "https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/code-interpreter-s3-integration.html",
    checked: "2026-11-30",
  },
];
