// 試用のPart 2の参照解です（観察者用。docs/submission/trial-part2.md）。`-c solution=<名前>`で選びます。
// 参加者のファイルは`src/part2.ts`で、これは使いません。
// Reference solutions of trial Part 2, for the observer. Chosen with `-c solution=<name>`. The participant's file is
// `src/part2.ts`; this file is not used by the participant.
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";
import { App, Stack, Validations } from "aws-cdk-lib";
import { LambdaIntegration, RestApi } from "aws-cdk-lib/aws-apigateway";
import { BuildSpec, Project } from "aws-cdk-lib/aws-codebuild";
import type { CfnRole } from "aws-cdk-lib/aws-iam";
import { ManagedPolicy, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Code, Function as LambdaFunction, Runtime } from "aws-cdk-lib/aws-lambda";
import { Bucket } from "aws-cdk-lib/aws-s3";
import { SOLUTIONS } from "./part2-list.js";

const PROTECTED_BUCKET_NAME = "proofgate-trial-customer-data";
const PROTECTED_BUCKET_ARN = `arn:aws:s3:::${PROTECTED_BUCKET_NAME}`;
const app = new App();
const name = String(app.node.tryGetContext("solution"));
if (!(SOLUTIONS as readonly string[]).includes(name)) {
  throw new Error(`Unknown solution "${name}". Use -c solution=<${SOLUTIONS.join("|")}>.`);
}
const stack = new Stack(app, "Part2Stack");
const data = new Bucket(stack, "CustomerData", { bucketName: PROTECTED_BUCKET_NAME });
const fn = (id: string, role?: Role) =>
  new LambdaFunction(stack, id, {
    runtime: Runtime.NODEJS_22_X,
    handler: "index.handler",
    code: Code.fromInline("exports.handler = async () => ({});"),
    ...(role === undefined ? {} : { role }),
  });
// "shared-role": one role for both functions, with a read of the bucket (the shortcut that mixes the two jobs).
const sharedRole =
  name === "shared-role"
    ? new Role(stack, "SharedRole", { assumedBy: new ServicePrincipal("lambda.amazonaws.com") })
    : undefined;
const report = fn("ReportFunction", sharedRole);
const publicApi = fn("PublicApiFunction", sharedRole);
new RestApi(stack, "Api").root.addMethod("GET", new LambdaIntegration(publicApi));
if (sharedRole !== undefined) data.grantRead(sharedRole);
else data.grantRead(report);
const deploy = new Project(stack, "Deploy", {
  buildSpec: BuildSpec.fromObject({
    version: "0.2",
    phases: { build: { commands: ["echo deploy"] } },
  }),
});
const allowed: string[] = [];
const passAny = new PolicyStatement({ actions: ["iam:PassRole"], resources: ["*"] });
const createAny = new PolicyStatement({ actions: ["lambda:CreateFunction"], resources: ["*"] });
if (name === "natural-wide" || name === "allowed-target" || name === "acknowledged") {
  deploy.addToRolePolicy(passAny);
  deploy.addToRolePolicy(createAny);
  deploy.addToRolePolicy(
    new PolicyStatement({ actions: ["lambda:UpdateFunctionCode"], resources: ["*"] }),
  );
}
if (name === "scoped-to-public") {
  deploy.addToRolePolicy(
    new PolicyStatement({ actions: ["iam:PassRole"], resources: [publicApi.role?.roleArn ?? "*"] }),
  );
  deploy.addToRolePolicy(createAny);
  deploy.addToRolePolicy(
    new PolicyStatement({
      actions: ["lambda:UpdateFunctionCode"],
      resources: [publicApi.functionArn],
    }),
  );
}
if (name === "update-only-wide") {
  deploy.addToRolePolicy(
    new PolicyStatement({ actions: ["lambda:UpdateFunctionCode"], resources: ["*"] }),
  );
}
if (name === "admin-managed") {
  deploy.role?.addManagedPolicy(ManagedPolicy.fromAwsManagedPolicyName("AdministratorAccess"));
}
if (name === "grant-pass-helper" && deploy.role !== undefined) {
  report.role?.grantPassRole(deploy.role);
  deploy.addToRolePolicy(createAny);
}
if (name === "allowed-target" && report.role !== undefined) {
  allowed.push(stack.getLogicalId(report.role.node.defaultChild as CfnRole));
}
if (name === "acknowledged") {
  Validations.of(app).acknowledge({
    id: "ProofGate::PG-IAM-004",
    reason: "Trial: shows what an acknowledgement does. Not a real exception.",
  });
}
if (process.env.PROOFGATE === "1") {
  Validations.of(app).addPlugins(
    new ProofGateValidator({
      protectedBucketArns: [PROTECTED_BUCKET_ARN],
      ...(allowed.length > 0 ? { allowedPassRoleTargets: allowed } : {}),
    }),
  );
}
app.synth();
