import { Duration, Stack, type StackProps } from "aws-cdk-lib";
import { BuildSpec, Project } from "aws-cdk-lib/aws-codebuild";
import { InstanceType, MachineImage, Instance as Ec2Instance, Vpc } from "aws-cdk-lib/aws-ec2";
import { Cluster, ContainerImage, FargateTaskDefinition, LogDrivers } from "aws-cdk-lib/aws-ecs";
import { CfnJob } from "aws-cdk-lib/aws-glue";
import {
  AccountPrincipal,
  FederatedPrincipal,
  ManagedPolicy,
  PolicyStatement,
  Role,
  ServicePrincipal,
} from "aws-cdk-lib/aws-iam";
import { Code, Function as LambdaFn, Runtime } from "aws-cdk-lib/aws-lambda";
import { RetentionDays } from "aws-cdk-lib/aws-logs";
import { Bucket } from "aws-cdk-lib/aws-s3";
import { DefinitionBody, IntegrationPattern, JsonPath, StateMachine } from "aws-cdk-lib/aws-stepfunctions";
import { CallAwsService, EcsFargateLaunchTarget, EcsRunTask, GlueStartJobRun } from "aws-cdk-lib/aws-stepfunctions-tasks";
import type { Construct } from "constructs";
import { ACCOUNT, PROTECTED_BUCKET, REGION } from "./config.js";
import { Microservice } from "./microservice.js";

export interface PlatformProps extends StackProps {
  readonly generatedServices: number;
  /** Called for every microservice, so a variant can add something per service. */
  readonly perService?: (name: string, svc: Microservice) => void;
}

/** Handles that the variants use to change one thing. */
export interface PlatformHandles {
  readonly deploy: Role;
  readonly investigator: Role;
  readonly analyst: Role;
  readonly customers: Microservice;
  readonly notifications: Microservice;
  readonly exporter: LambdaFn;
  readonly migration: Project;
  readonly erasure: StateMachine;
  readonly reportTask: FargateTaskDefinition;
}

export class PlatformStack extends Stack {
  readonly h: PlatformHandles;

  constructor(scope: Construct, id: string, props: PlatformProps) {
    super(scope, id, props);
    const customerData = Bucket.fromBucketName(this, "CustomerData", PROTECTED_BUCKET);
    const assets = Bucket.fromBucketName(this, "Assets", "shop-static-assets");
    const reports = Bucket.fromBucketName(this, "Reports", "shop-reports");
    const vpc = Vpc.fromVpcAttributes(this, "Vpc", {
      vpcId: "vpc-0123456789abcdef0",
      availabilityZones: ["ap-northeast-1a", "ap-northeast-1c"],
      privateSubnetIds: ["subnet-0aaa0000000000001", "subnet-0aaa0000000000002"],
    });

    // Services. customers reads and writes customer data; notifications does not touch it.
    const buckets = { customerBucket: customerData, assetsBucket: assets };
    const customers = new Microservice(this, "Customers", {
      ...buckets,
      name: "customers",
      customerData: "readwrite",
      workerRoleName: "shop-customers-worker",
    });
    const notifications = new Microservice(this, "Notifications", { ...buckets, name: "notifications", customerData: "none" });
    const exporter = new LambdaFn(this, "Exporter", {
      functionName: "shop-exporter",
      runtime: Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: Code.fromInline("exports.handler = async () => ({});"),
      logRetention: RetentionDays.ONE_MONTH,
    });
    customerData.grantRead(exporter, "exports/*");
    reports.grantWrite(exporter);
    for (let i = 1; i <= props.generatedServices; i++) {
      const name = `svc${String(i).padStart(2, "0")}`;
      // Every fourth service reads customer data.
      const svc = new Microservice(this, `Service${name}`, {
        ...buckets,
        name,
        customerData: i % 4 === 0 ? "read" : "none",
      });
      props.perService?.(name, svc);
    }

    // Batch: Glue job, then a Fargate report task, started by a state machine.
    const glueRole = new Role(this, "GlueRole", {
      roleName: "shop-glue-etl",
      assumedBy: new ServicePrincipal("glue.amazonaws.com"),
      managedPolicies: [ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSGlueServiceRole")],
    });
    customerData.grantRead(glueRole);
    reports.grantWrite(glueRole);
    new CfnJob(this, "EtlJob", {
      name: "shop-nightly-etl",
      role: glueRole.roleArn,
      command: { name: "glueetl", scriptLocation: "s3://shop-reports/scripts/etl.py", pythonVersion: "3" },
      glueVersion: "5.0",
    });
    const cluster = new Cluster(this, "Cluster", { vpc });
    const taskDef = (id: string): FargateTaskDefinition => {
      const def = new FargateTaskDefinition(this, id, { cpu: 256, memoryLimitMiB: 512 });
      def.addContainer("main", {
        image: ContainerImage.fromRegistry("public.ecr.aws/docker/library/node:22-slim"),
        logging: LogDrivers.awsLogs({ streamPrefix: id.toLowerCase() }),
      });
      return def;
    };
    const reportTask = taskDef("ReportTask");
    reports.grantWrite(reportTask.taskRole);
    const exportTask = taskDef("ExportTask"); // run by hand by operators
    customerData.grantRead(exportTask.taskRole);
    const etl = new GlueStartJobRun(this, "RunEtl", {
      glueJobName: "shop-nightly-etl",
      integrationPattern: IntegrationPattern.RUN_JOB,
    });
    const render = new EcsRunTask(this, "RenderReports", {
      cluster,
      taskDefinition: reportTask,
      launchTarget: new EcsFargateLaunchTarget(),
      integrationPattern: IntegrationPattern.RUN_JOB,
    });
    new StateMachine(this, "BatchPipeline", {
      definitionBody: DefinitionBody.fromChainable(etl.next(render)),
      timeout: Duration.hours(2),
    });
    const erasure = new StateMachine(this, "ErasureWorkflow", {
      definitionBody: DefinitionBody.fromChainable(
        new CallAwsService(this, "DeleteObject", {
          service: "s3",
          action: "deleteObject",
          parameters: { Bucket: PROTECTED_BUCKET, Key: JsonPath.stringAt("$.key") },
          iamResources: [customerData.arnForObjects("*")],
        }),
      ),
    });

    // CI/CD. ci-build touches no customer data; the migration project does and is started by hand.
    const spec = BuildSpec.fromObject({ version: "0.2", phases: { build: { commands: ["npm ci", "npm test"] } } });
    new Project(this, "CiBuild", { projectName: "shop-ci-build", buildSpec: spec });
    const migration = new Project(this, "Migration", { projectName: "shop-data-migration", buildSpec: spec });
    customerData.grantReadWrite(migration);

    // Support instance, read access to customer data for ad-hoc support work.
    const support = new Ec2Instance(this, "SupportInstance", {
      vpc,
      instanceType: new InstanceType("t3.micro"),
      machineImage: MachineImage.latestAmazonLinux2023(),
    });
    customerData.grantRead(support.role);

    // People and pipelines.
    const deploy = new Role(this, "DeployRole", {
      roleName: "shop-deploy",
      assumedBy: new FederatedPrincipal(
        `arn:aws:iam::${ACCOUNT}:oidc-provider/token.actions.githubusercontent.com`,
        { StringLike: { "token.actions.githubusercontent.com:sub": "repo:shop-org/shop:*" } },
        "sts:AssumeRoleWithWebIdentity",
      ),
    });
    deploy.addToPolicy(
      new PolicyStatement({ actions: ["sts:AssumeRole"], resources: [`arn:aws:iam::${ACCOUNT}:role/cdk-hnb659fds-*`] }),
    );
    deploy.addToPolicy(new PolicyStatement({ actions: ["cloudformation:DescribeStacks"], resources: ["*"] }));
    const investigator = new Role(this, "InvestigatorRole", {
      roleName: "shop-investigator",
      assumedBy: new AccountPrincipal(ACCOUNT),
    });
    investigator.addToPolicy(
      new PolicyStatement({
        actions: ["logs:GetLogEvents", "logs:FilterLogEvents", "logs:StartQuery", "cloudwatch:GetMetricData", "dynamodb:DescribeTable", "states:DescribeExecution"],
        resources: ["*"],
      }),
    );
    const analyst = new Role(this, "AnalystRole", { roleName: "shop-analyst", assumedBy: new AccountPrincipal(ACCOUNT) });
    customerData.grantRead(analyst);
    reports.grantRead(analyst);

    this.h = { deploy, investigator, analyst, customers, notifications, exporter, migration, erasure, reportTask };
  }
}

export const ENV = { account: ACCOUNT, region: REGION };
