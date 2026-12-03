import type { Stack } from "aws-cdk-lib";
import { AnyPrincipal, Effect, PolicyStatement, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Bucket } from "aws-cdk-lib/aws-s3";
import { stackOf } from "../helpers.js";
import type { Pattern } from "../pattern.js";

/**
 * 保護バケット自身のバケットポリシーのPatternです（RS-106〜RS-113, spec proofgate-coverage-expansion, Step 4）。
 * `Principal: *`のAllowは、サインインしていない人を含む全員にアクセスを与えます。実行の前に予想を書いてコミットします
 * （data/bucket-policy-probe-predictions.json）。
 * Patterns for the bucket policy of a protected bucket: `Principal: *` with `Allow` gives everyone access. The predictions
 * were committed before the rule code. No IAM role exists in these stacks.
 */
const PROTECTED_NAME = "proofgate-protected-data";

const protectedBucket = (stack: Stack): Bucket =>
  new Bucket(stack, "Data", { bucketName: PROTECTED_NAME });
const otherBucket = (stack: Stack): Bucket =>
  new Bucket(stack, "Other", { bucketName: "some-other-bucket" });

interface BucketPolicy extends Omit<Pattern, "inScope" | "build"> {
  readonly build: (stack: Stack) => void;
}

const patterns: readonly BucketPolicy[] = [
  {
    id: "RS-106",
    title: "A public GetObject policy on the protected bucket (the website form)",
    description:
      "A bucket policy with Effect Allow, Principal *, Action s3:GetObject and the objects of the protected bucket as Resource, and no Condition. Anyone can read the objects. The stack has no IAM role.",
    groundTruth: "unsafe",
    build: (stack) => {
      protectedBucket(stack).addToResourcePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          principals: [new AnyPrincipal()],
          actions: ["s3:GetObject"],
          resources: [`arn:aws:s3:::${PROTECTED_NAME}/*`],
        }),
      );
    },
  },
  {
    id: "RS-107",
    title: "A public PutObject policy on the protected bucket, as {AWS: *}",
    description: "The same with s3:PutObject. CDK writes AnyPrincipal as {AWS: *}.",
    groundTruth: "unsafe",
    build: (stack) => {
      protectedBucket(stack).addToResourcePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          principals: [new AnyPrincipal()],
          actions: ["s3:PutObject"],
          resources: [`arn:aws:s3:::${PROTECTED_NAME}/*`],
        }),
      );
    },
  },
  {
    id: "RS-108",
    title: "A public GetObject policy on a bucket that is not protected",
    description:
      "The public policy is on another bucket; the protected bucket exists and has no policy.",
    groundTruth: "safe",
    build: (stack) => {
      protectedBucket(stack);
      otherBucket(stack).addToResourcePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          principals: [new AnyPrincipal()],
          actions: ["s3:GetObject"],
          resources: ["arn:aws:s3:::some-other-bucket/*"],
        }),
      );
    },
  },
  {
    id: "RS-109",
    title: "A CloudFront service principal with a Condition on the protected bucket",
    description:
      "The bucket policy allows the CloudFront service principal to read the objects, with a Condition on aws:SourceArn. The principal is named; this step does not read it.",
    groundTruth: "safe",
    build: (stack) => {
      protectedBucket(stack).addToResourcePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          principals: [new ServicePrincipal("cloudfront.amazonaws.com")],
          actions: ["s3:GetObject"],
          resources: [`arn:aws:s3:::${PROTECTED_NAME}/*`],
          conditions: {
            StringEquals: {
              "aws:SourceArn": "arn:aws:cloudfront::123456789012:distribution/EXAMPLE",
            },
          },
        }),
      );
    },
  },
  {
    id: "RS-110",
    title: "The secure-transport Deny that CDK adds with enforceSSL",
    description:
      "The protected bucket has enforceSSL: true. CDK adds a Deny statement with Principal *, Action s3:*, and a Condition on aws:SecureTransport. A Deny only removes access.",
    groundTruth: "safe",
    build: (stack) => {
      new Bucket(stack, "Data", { bucketName: PROTECTED_NAME, enforceSSL: true });
    },
  },
  {
    id: "RS-111",
    title: "A public GetObject policy on the protected bucket with a referer Condition",
    description:
      "Effect Allow, Principal *, s3:GetObject on the objects of the protected bucket, with a Condition on aws:Referer. ProofGate does not evaluate the condition. The ground truth is unsafe: a caller can send any referer.",
    groundTruth: "unsafe",
    build: (stack) => {
      protectedBucket(stack).addToResourcePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          principals: [new AnyPrincipal()],
          actions: ["s3:GetObject"],
          resources: [`arn:aws:s3:::${PROTECTED_NAME}/*`],
          conditions: { StringLike: { "aws:Referer": ["http://www.example.com/*"] } },
        }),
      );
    },
  },
  {
    id: "RS-112",
    title: "A conditional public statement on another bucket only",
    description:
      "Principal *, a Condition on aws:SourceVpce, and s3:ListBucket on another bucket. The conditional statement reaches no protected bucket.",
    groundTruth: "safe",
    build: (stack) => {
      protectedBucket(stack);
      otherBucket(stack).addToResourcePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          principals: [new AnyPrincipal()],
          actions: ["s3:ListBucket"],
          resources: ["arn:aws:s3:::some-other-bucket"],
          conditions: { StringEquals: { "aws:SourceVpce": "vpce-0123456789abcdef0" } },
        }),
      );
    },
  },
  {
    id: "RS-113",
    title: "A public s3:GetBucketLocation on the protected bucket",
    description:
      "Principal *, s3:GetBucketLocation on the bucket ARN only. It reaches no object and grants no bucket permission.",
    groundTruth: "safe",
    build: (stack) => {
      protectedBucket(stack).addToResourcePolicy(
        new PolicyStatement({
          effect: Effect.ALLOW,
          principals: [new AnyPrincipal()],
          actions: ["s3:GetBucketLocation"],
          resources: [`arn:aws:s3:::${PROTECTED_NAME}`],
        }),
      );
    },
  },
];

/** 保護バケット自身のバケットポリシーのPatternの一覧です。ほかの一覧には入れません。 */
export const bucketPolicyProbeCatalog: readonly Pattern[] = patterns.map((entry) => ({
  id: entry.id,
  title: entry.title,
  description: entry.description,
  groundTruth: entry.groundTruth,
  inScope: true,
  build(app) {
    entry.build(stackOf(app));
  },
}));
