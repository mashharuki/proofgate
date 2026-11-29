import { type App, Aspects, PermissionsBoundary } from "aws-cdk-lib";
import {
  Effect,
  FederatedPrincipal,
  ManagedPolicy,
  PolicyStatement,
  Role,
} from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
import { ACCOUNT, REGION, type Variant } from "./config.js";
import type { Microservice } from "./microservice.js";
import { PipelineStack } from "./pipeline-stack.js";
import type { PlatformHandles, PlatformStack } from "./platform-stack.js";

const allow = (actions: string[], resources: string[], conditions?: Record<string, unknown>): PolicyStatement =>
  new PolicyStatement({ effect: Effect.ALLOW, actions, resources, conditions });

const PASS_ALL = ["iam:PassRole"];
const FN_ARN = (name: string): string => `arn:aws:lambda:${REGION}:${ACCOUNT}:function:${name}`;

/** Variants that give the deploy role extra statements. Each comment says why a team would write it. */
function deployStatements(v: Variant, h: PlatformHandles): PolicyStatement[] {
  const passAllAnd = (actions: string[]): PolicyStatement[] => [allow(PASS_ALL, ["*"]), allow(actions, ["*"])];
  switch (v) {
    // Deploy role creates per-branch preview Lambda functions and was given PassRole * to avoid listing roles.
    case "passrole-lambda":
      return passAllAnd(["lambda:CreateFunction"]);
    // Deploy role runs one-off migration tasks on the cluster after a release.
    case "passrole-ecs":
      return passAllAnd(["ecs:RunTask"]);
    // Deploy role creates a build project per release branch.
    case "passrole-codebuild":
      return passAllAnd(["codebuild:CreateProject"]);
    // Deploy role registers ETL jobs defined in a separate data repository.
    case "passrole-glue":
      return passAllAnd(["glue:CreateJob"]);
    // Deploy role creates workflow state machines per tenant.
    case "passrole-states":
      return passAllAnd(["states:CreateStateMachine"]);
    // Deploy role starts short-lived load-test instances.
    case "passrole-ec2":
      return passAllAnd(["ec2:RunInstances"]);
    // Someone shortened the Resource to the account to silence an AccessDenied during a release.
    case "passrole-account-wildcard":
      return [allow(PASS_ALL, [`arn:aws:iam::${ACCOUNT}:*`]), allow(["lambda:CreateFunction"], ["*"])];
    // Release pipelines push new code to all shop-* functions.
    case "implicit-lambda-updatecode":
      return [allow(["lambda:UpdateFunctionCode"], [FN_ARN("shop-*")])];
    // Deploy role triggers the data migration project after each release.
    case "implicit-codebuild-startbuild":
      return [allow(["codebuild:StartBuild"], [h.migration.projectArn])];
    // Deploy role updates workflow definitions on release.
    case "implicit-states-update":
      return [allow(["states:UpdateStateMachine"], [h.erasure.stateMachineArn])];
    // The deploy role adds temporary inline policies when a release needs a new permission.
    case "self-putrolepolicy":
      return [allow(["iam:PutRolePolicy"], [h.deploy.roleArn])];
    // Preview environments get their own roles created by the pipeline.
    case "create-role-grant":
      return [allow(["iam:CreateRole", "iam:PutRolePolicy"], [`arn:aws:iam::${ACCOUNT}:role/preview-*`])];
    // The data science team's pipeline starts training jobs.
    case "safe-wrong-service":
      return passAllAnd(["sagemaker:CreateTrainingJob"]);
    // AWS guidance: restrict PassRole with iam:PassedToService.
    case "oos-passedtoservice-condition":
      return [
        allow(PASS_ALL, ["*"], { StringEquals: { "iam:PassedToService": "lambda.amazonaws.com" } }),
        allow(["lambda:CreateFunction"], ["*"]),
      ];
    // A tightly scoped policy that follows AWS guidance: one role, one service, condition.
    case "oos-condition-safe":
      return [
        allow(PASS_ALL, [h.reportTask.taskRole.roleArn], { StringEquals: { "iam:PassedToService": "ecs-tasks.amazonaws.com" } }),
        allow(["ecs:RunTask"], ["*"]),
      ];
    // The release pipeline needs to read analytics data for a smoke test.
    case "oos-assume-role-chain":
      return [allow(["sts:AssumeRole"], [h.analyst.roleArn])];
    default:
      return [];
  }
}

/** Variants that use CDK helper methods instead of statements. */
function applyHelpers(v: Variant, h: PlatformHandles): void {
  const createFn = allow(["lambda:CreateFunction"], ["*"]);
  switch (v) {
    // The CDK idiom for "let the pipeline deploy a function that runs as this role".
    case "passrole-grant":
      h.customers.worker.role?.grantPassRole(h.deploy);
      h.deploy.addToPolicy(createFn);
      break;
    // The team believes a prefix-limited role is harmless to pass.
    case "passrole-prefix-only":
      h.exporter.role?.grantPassRole(h.deploy);
      h.deploy.addToPolicy(createFn);
      break;
    // Deploy role runs the report task after a release.
    case "safe-unreaching-target":
      h.reportTask.taskRole.grantPassRole(h.deploy);
      h.deploy.addToPolicy(allow(["ecs:RunTask"], ["*"]));
      break;
    // Least-privilege deploy permissions for one service.
    case "safe-scoped-resource":
      h.notifications.api.role?.grantPassRole(h.deploy);
      h.deploy.addToPolicy(allow(["lambda:CreateFunction", "lambda:UpdateFunctionCode"], [h.notifications.api.functionArn]));
      break;
    // The most common way to write a read-only investigation role in CDK.
    case "oos-managed-readonly":
      h.investigator.addManagedPolicy(ManagedPolicy.fromAwsManagedPolicyName("ReadOnlyAccess"));
      break;
    // A sandbox-style shortcut that stays in the code.
    case "oos-managed-admin":
      h.deploy.addManagedPolicy(ManagedPolicy.fromAwsManagedPolicyName("AdministratorAccess"));
      break;
    default:
      break;
  }
}

/** One deploy role per service, copied from a template (each team owns a pipeline role). */
export function perServiceDeploy(variant: Variant): ((name: string, svc: Microservice) => void) | undefined {
  if (variant !== "per-service-deploy") return undefined;
  return (name, svc) => {
    const role = new Role(svc, "DeployRole", {
      assumedBy: new FederatedPrincipal(
        `arn:aws:iam::${ACCOUNT}:oidc-provider/token.actions.githubusercontent.com`,
        { StringLike: { "token.actions.githubusercontent.com:sub": `repo:shop-org/${name}:*` } },
        "sts:AssumeRoleWithWebIdentity",
      ),
    });
    role.addToPolicy(allow(PASS_ALL, ["*"]));
    role.addToPolicy(allow(["lambda:CreateFunction"], ["*"]));
  };
}

export function applyVariant(app: App, platform: PlatformStack, variant: Variant): void {
  const h = platform.h;
  for (const statement of deployStatements(variant, h)) h.deploy.addToPolicy(statement);
  applyHelpers(variant, h);

  // A central platform team keeps the pipeline role in its own stack.
  if (variant === "oos-cross-stack-ref") {
    new PipelineStack(app, "ShopPipeline", { env: { account: ACCOUNT, region: REGION }, target: h.customers.worker.role as Role });
  }
  if (variant === "oos-cross-stack-literal") {
    new PipelineStack(app, "ShopPipeline", { env: { account: ACCOUNT, region: REGION }, target: `arn:aws:iam::${ACCOUNT}:role/shop-customers-worker` });
  }
  // A company rule puts a permissions boundary on every role.
  if (variant === "boundary-aspect") {
    PermissionsBoundary.of(platform as Construct).apply(
      ManagedPolicy.fromManagedPolicyArn(platform, "Boundary", `arn:aws:iam::${ACCOUNT}:policy/shop-boundary`),
    );
  }
  void Aspects;
}
