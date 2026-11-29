import { RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import { PROTECTED_BUCKET } from "./config.js";

/** Buckets of the shop. The protected bucket has a fixed name (ProofGate needs a literal ARN). */
export class DataStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);
    const common = {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
    };
    new Bucket(this, "CustomerData", {
      ...common,
      bucketName: PROTECTED_BUCKET,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    new Bucket(this, "Logs", {
      ...common,
      bucketName: "shop-logs",
      removalPolicy: RemovalPolicy.RETAIN,
    });
    new Bucket(this, "StaticAssets", {
      ...common,
      bucketName: "shop-static-assets",
      removalPolicy: RemovalPolicy.RETAIN,
    });
    new Bucket(this, "Reports", {
      ...common,
      bucketName: "shop-reports",
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });
  }
}
