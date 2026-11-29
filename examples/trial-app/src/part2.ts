// 試用のPart 2の出発点です（docs/submission/trial-part2.md）。このファイルにスタックを書き足します。
// The starting point of trial Part 2 (docs/submission/trial-part2.md). Add the stack to this file.
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";
import { App, Stack, Validations } from "aws-cdk-lib";
import { Bucket } from "aws-cdk-lib/aws-s3";

// The bucket to protect. ProofGate needs a literal ARN, so the bucket has a fixed name.
const PROTECTED_BUCKET_NAME = "proofgate-trial-customer-data";
const PROTECTED_BUCKET_ARN = `arn:aws:s3:::${PROTECTED_BUCKET_NAME}`;

const app = new App();
const stack = new Stack(app, "Part2Stack");
export const data = new Bucket(stack, "CustomerData", { bucketName: PROTECTED_BUCKET_NAME });

// TASK: add here
//   1. ReportFunction: a Lambda function that reads the objects of CustomerData.
//   2. PublicApiFunction: a Lambda function behind an API Gateway REST API, for the public. It must not read CustomerData.
//   3. Deploy: a CodeBuild project whose role is used to deploy the two functions (it may create and update them).

// Register ProofGate only when PROOFGATE=1, so plain synth is not affected.
if (process.env.PROOFGATE === "1") {
  // Say that the gate is on, because CDK prints nothing about a plugin that passes.
  console.error(`ProofGate is on: protected bucket ${PROTECTED_BUCKET_ARN}`);
  Validations.of(app).addPlugins(
    new ProofGateValidator({ protectedBucketArns: [PROTECTED_BUCKET_ARN] }),
  );
}
app.synth();
