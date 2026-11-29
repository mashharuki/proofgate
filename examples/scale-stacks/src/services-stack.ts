import { Stack, type StackProps } from "aws-cdk-lib";
import { Bucket } from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import { PROTECTED_BUCKET } from "./config.js";
import { Microservice } from "./microservice.js";

export interface ServicesProps extends StackProps {
  readonly first: number;
  readonly count: number;
  /** Called for every microservice, so a variant can add something per service. */
  readonly perService?: (name: string, svc: Microservice) => void;
}

/** A group of generated microservices (a stack holds at most 500 resources). */
export class ServicesStack extends Stack {
  constructor(scope: Construct, id: string, props: ServicesProps) {
    super(scope, id, props);
    const customerBucket = Bucket.fromBucketName(this, "CustomerData", PROTECTED_BUCKET);
    const assetsBucket = Bucket.fromBucketName(this, "Assets", "shop-static-assets");
    for (let i = props.first; i < props.first + props.count; i++) {
      const name = `svc${String(i).padStart(2, "0")}`;
      // Every fourth service reads customer data.
      const svc = new Microservice(this, `Service${name}`, {
        customerBucket,
        assetsBucket,
        name,
        customerData: i % 4 === 0 ? "read" : "none",
      });
      props.perService?.(name, svc);
    }
  }
}
