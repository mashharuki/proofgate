import { Duration } from "aws-cdk-lib";
import { LambdaIntegration, RestApi } from "aws-cdk-lib/aws-apigateway";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";
import { Rule, Schedule } from "aws-cdk-lib/aws-events";
import { LambdaFunction as LambdaTarget } from "aws-cdk-lib/aws-events-targets";
import { ManagedPolicy, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Code, type IFunction, Function as LambdaFn, Runtime } from "aws-cdk-lib/aws-lambda";
import { SqsEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { RetentionDays } from "aws-cdk-lib/aws-logs";
import type { IBucket } from "aws-cdk-lib/aws-s3";
import { Queue } from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";

export interface MicroserviceProps {
  readonly name: string;
  /** Access of the worker to the protected bucket: none, read, or read and write. */
  readonly customerData: "none" | "read" | "readwrite";
  readonly customerBucket: IBucket;
  readonly assetsBucket: IBucket;
  /** Fixed name for the worker role (used by the services that other policies refer to by ARN). */
  readonly workerRoleName?: string;
}

/** One microservice: REST API + Lambda, SQS queue + worker Lambda, DynamoDB table, EventBridge schedule. */
export class Microservice extends Construct {
  readonly api: LambdaFn;
  readonly worker: LambdaFn;

  constructor(scope: Construct, id: string, props: MicroserviceProps) {
    super(scope, id);
    const fn = (suffix: string, role?: Role): LambdaFn =>
      new LambdaFn(this, suffix, {
        functionName: `shop-${props.name}-${suffix.toLowerCase()}`,
        runtime: Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: Code.fromInline("exports.handler = async () => ({ statusCode: 200, body: 'ok' });"),
        timeout: Duration.seconds(30),
        logRetention: RetentionDays.ONE_MONTH,
        role,
      });

    const table = new Table(this, "Table", {
      partitionKey: { name: "pk", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
    });
    const queue = new Queue(this, "Queue", { visibilityTimeout: Duration.seconds(60) });

    this.api = fn("Api");
    const workerRole = props.workerRoleName
      ? new Role(this, "WorkerRole", {
          roleName: props.workerRoleName,
          assumedBy: new ServicePrincipal("lambda.amazonaws.com"),
          managedPolicies: [
            ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole"),
          ],
        })
      : undefined;
    this.worker = fn("Worker", workerRole);

    table.grantReadWriteData(this.api);
    table.grantReadWriteData(this.worker);
    queue.grantSendMessages(this.api);
    this.worker.addEventSource(new SqsEventSource(queue));
    props.assetsBucket.grantRead(this.api);
    if (props.customerData === "read") props.customerBucket.grantRead(this.worker);
    if (props.customerData === "readwrite") props.customerBucket.grantReadWrite(this.worker);

    const restApi = new RestApi(this, "RestApi", { restApiName: `shop-${props.name}` });
    restApi.root.addResource(props.name).addMethod("ANY", new LambdaIntegration(this.api));
    new Rule(this, "Nightly", {
      schedule: Schedule.rate(Duration.hours(6)),
      targets: [new LambdaTarget(this.worker as IFunction)],
    });
  }
}
