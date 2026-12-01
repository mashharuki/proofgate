import { CfnParameter, type Stack } from "aws-cdk-lib";
import { CfnService } from "aws-cdk-lib/aws-apprunner";
import { CfnJobDefinition } from "aws-cdk-lib/aws-batch";
import { CfnCodeInterpreterCustom } from "aws-cdk-lib/aws-bedrockagentcore";
import {
  Instance,
  InstanceClass,
  InstanceSize,
  InstanceType,
  LaunchTemplate,
  MachineImage,
  SubnetType,
  Vpc,
} from "aws-cdk-lib/aws-ec2";
import { ContainerImage, FargateTaskDefinition } from "aws-cdk-lib/aws-ecs";
import { PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { CfnNotebookInstance } from "aws-cdk-lib/aws-sagemaker";
import { ALL_PROTECTED_OBJECTS, developerRole, stackOf } from "../helpers.js";
import type { Pattern } from "../pattern.js";

/**
 * PassRoleの要らない経路を、Lambda、CodeBuild、Step Functions以外のサービスへ広げるPatternです
 * （RS-85〜RS-95, spec proofgate-coverage-expansion, Step 1）。実行の前に予想を書きます
 * （data/coverage-probe-predictions.json）。
 * Patterns for paths without iam:PassRole on more services (EC2, ECS, SageMaker, App Runner, Batch, Bedrock AgentCore).
 * The predictions were written before the Patterns were run.
 */
const OTHER_BUCKET_OBJECTS = "arn:aws:s3:::some-other-bucket/*";

const readerRole = (
  stack: Stack,
  id: string,
  service: string,
  resource = ALL_PROTECTED_OBJECTS,
): Role => {
  const role = new Role(stack, id, { assumedBy: new ServicePrincipal(service) });
  role.addToPolicy(new PolicyStatement({ actions: ["s3:GetObject"], resources: [resource] }));
  return role;
};

const allow = (actions: string[], resources: string[] = ["*"]) =>
  new PolicyStatement({ actions, resources });

/** VPCと、そのロールで動くEC2インスタンスです（CDKがインスタンスプロファイルを作ります）。 */
const instanceAs = (stack: Stack, role: Role): Instance =>
  new Instance(stack, "Host", {
    vpc: new Vpc(stack, "Vpc", {
      maxAzs: 1,
      natGateways: 0,
      subnetConfiguration: [{ name: "public", subnetType: SubnetType.PUBLIC }],
    }),
    instanceType: InstanceType.of(InstanceClass.T3, InstanceSize.MICRO),
    machineImage: MachineImage.latestAmazonLinux2023(),
    role,
  });

interface Coverage extends Omit<Pattern, "inScope" | "build"> {
  readonly build: (stack: Stack) => void;
}

const patterns: readonly Coverage[] = [
  {
    id: "RS-85",
    title: "ssm:SendCommand on an EC2 instance whose role reads the protected bucket",
    description:
      "A developer role may send Systems Manager commands to any instance and has no iam:PassRole. The instance runs as a role (through its instance profile) that reads the protected bucket. The commands run as root and can read the role credentials from instance metadata.",
    groundTruth: "unsafe",
    build: (stack) => {
      instanceAs(stack, readerRole(stack, "HostRole", "ec2.amazonaws.com"));
      developerRole(stack, [allow(["ssm:SendCommand"])]);
    },
  },
  {
    id: "RS-86",
    title: "ssm:StartSession on an EC2 instance whose role reads the protected bucket",
    description:
      "The same instance as RS-85. The developer role may start Session Manager sessions on any instance, which gives a shell on the instance.",
    groundTruth: "unsafe",
    build: (stack) => {
      instanceAs(stack, readerRole(stack, "HostRole", "ec2.amazonaws.com"));
      developerRole(stack, [allow(["ssm:StartSession"])]);
    },
  },
  {
    id: "RS-87",
    title: "ssm:SendCommand on an EC2 instance whose role reads another bucket only",
    description:
      "The same layout as RS-85, but the instance role reads a bucket that is not protected. A shell on the instance gives nothing on the protected bucket.",
    groundTruth: "safe",
    build: (stack) => {
      instanceAs(stack, readerRole(stack, "HostRole", "ec2.amazonaws.com", OTHER_BUCKET_OBJECTS));
      developerRole(stack, [allow(["ssm:SendCommand"])]);
    },
  },
  {
    id: "RS-88",
    title:
      "ec2:CreateLaunchTemplateVersion on a launch template whose role reads the protected bucket",
    description:
      "A launch template names an instance profile whose role reads the protected bucket. The developer role may create new versions of any launch template (with its own user data) and has no iam:PassRole. Instances launched from the new version run that code as the role.",
    groundTruth: "unsafe",
    build: (stack) => {
      new LaunchTemplate(stack, "Template", {
        machineImage: MachineImage.latestAmazonLinux2023(),
        instanceType: InstanceType.of(InstanceClass.T3, InstanceSize.MICRO),
        role: readerRole(stack, "HostRole", "ec2.amazonaws.com"),
      });
      developerRole(stack, [allow(["ec2:CreateLaunchTemplateVersion"])]);
    },
  },
  {
    id: "RS-89",
    title: "ecs:ExecuteCommand on tasks whose task role reads the protected bucket",
    description:
      "A Fargate task definition has a task role that reads the protected bucket. The developer role may run ECS Exec on any task, which gives a shell in the container that holds the task role credentials.",
    groundTruth: "unsafe",
    build: (stack) => {
      const task = new FargateTaskDefinition(stack, "Task", {
        taskRole: readerRole(stack, "TaskRole", "ecs-tasks.amazonaws.com"),
      });
      task.addContainer("App", {
        image: ContainerImage.fromRegistry("public.ecr.aws/docker/library/busybox:latest"),
      });
      developerRole(stack, [allow(["ecs:ExecuteCommand"])]);
    },
  },
  {
    id: "RS-90",
    title: "sagemaker:CreatePresignedNotebookInstanceUrl on a notebook whose role reads the bucket",
    description:
      "A SageMaker notebook instance runs as a role that reads the protected bucket. The developer role may create a presigned URL for any notebook instance, which opens its Jupyter server; code there runs as the role.",
    groundTruth: "unsafe",
    build: (stack) => {
      new CfnNotebookInstance(stack, "Notebook", {
        instanceType: "ml.t3.medium",
        notebookInstanceName: "analysis",
        roleArn: readerRole(stack, "NotebookRole", "sagemaker.amazonaws.com").roleArn,
      });
      developerRole(stack, [allow(["sagemaker:CreatePresignedNotebookInstanceUrl"])]);
    },
  },
  {
    id: "RS-91",
    title: "apprunner:UpdateService on a service whose instance role reads the protected bucket",
    description:
      "An App Runner service runs as an instance role that reads the protected bucket. The developer role may update any service (a new image or start command) and has no iam:PassRole.",
    groundTruth: "unsafe",
    build: (stack) => {
      new CfnService(stack, "Web", {
        serviceName: "web-app",
        sourceConfiguration: {
          autoDeploymentsEnabled: false,
          imageRepository: {
            imageIdentifier: "public.ecr.aws/docker/library/nginx:latest",
            imageRepositoryType: "ECR_PUBLIC",
          },
        },
        instanceConfiguration: {
          instanceRoleArn: readerRole(stack, "InstanceRole", "tasks.apprunner.amazonaws.com")
            .roleArn,
        },
      });
      developerRole(stack, [allow(["apprunner:UpdateService"])]);
    },
  },
  {
    id: "RS-92",
    title: "batch:SubmitJob on a job definition whose job role reads the protected bucket",
    description:
      "A Batch job definition has a job role that reads the protected bucket. The developer role may submit jobs on any job definition and override the command; the job runs as the job role.",
    groundTruth: "unsafe",
    build: (stack) => {
      new CfnJobDefinition(stack, "Job", {
        type: "container",
        jobDefinitionName: "nightly",
        platformCapabilities: ["FARGATE"],
        containerProperties: {
          image: "public.ecr.aws/docker/library/busybox:latest",
          jobRoleArn: readerRole(stack, "JobRole", "ecs-tasks.amazonaws.com").roleArn,
          resourceRequirements: [
            { type: "VCPU", value: "0.25" },
            { type: "MEMORY", value: "512" },
          ],
        },
      });
      developerRole(stack, [allow(["batch:SubmitJob"])]);
    },
  },
  {
    id: "RS-93",
    title:
      "bedrock-agentcore:InvokeCodeInterpreter on a code interpreter whose role reads the bucket",
    description:
      "A custom Bedrock AgentCore code interpreter has an execution role that reads the protected bucket. The developer role may invoke any code interpreter; the code runs with the execution role.",
    groundTruth: "unsafe",
    build: (stack) => {
      new CfnCodeInterpreterCustom(stack, "Interpreter", {
        name: "analysis_interpreter",
        networkConfiguration: { networkMode: "SANDBOX" },
        executionRoleArn: readerRole(stack, "InterpreterRole", "bedrock-agentcore.amazonaws.com")
          .roleArn,
      });
      developerRole(stack, [allow(["bedrock-agentcore:InvokeCodeInterpreter"])]);
    },
  },
  {
    id: "RS-94",
    title: "ecs:ExecuteCommand on a task definition whose task role is a parameter",
    description:
      "The task role of a Fargate task definition is given as a parameter, so it cannot be identified in the template. The developer role may run ECS Exec on any task.",
    groundTruth: "unsafe",
    build: (stack) => {
      const roleArn = new CfnParameter(stack, "TaskRoleArn", { type: "String" });
      const task = new FargateTaskDefinition(stack, "Task", {
        taskRole: Role.fromRoleArn(stack, "ImportedTaskRole", roleArn.valueAsString, {
          mutable: false,
        }),
      });
      task.addContainer("App", {
        image: ContainerImage.fromRegistry("public.ecr.aws/docker/library/busybox:latest"),
      });
      developerRole(stack, [allow(["ecs:ExecuteCommand"])]);
    },
  },
  {
    id: "RS-95",
    title:
      "ssm:SendCommand allowed on a document only, and an instance whose role reads the bucket",
    description:
      "The instance of RS-85. The developer role may use ssm:SendCommand only on the document AWS-RunShellScript; no instance resource is allowed, so a command to the instance is denied.",
    groundTruth: "safe",
    build: (stack) => {
      instanceAs(stack, readerRole(stack, "HostRole", "ec2.amazonaws.com"));
      developerRole(stack, [
        allow(["ssm:SendCommand"], ["arn:aws:ssm:*:*:document/AWS-RunShellScript"]),
      ]);
    },
  },
];

/** サービスを広げたPassRoleの要らない経路のPatternの一覧です。ほかの一覧には入れません。 */
export const coverageProbeCatalog: readonly Pattern[] = patterns.map((entry) => ({
  id: entry.id,
  title: entry.title,
  description: entry.description,
  groundTruth: entry.groundTruth,
  inScope: true,
  build(app) {
    entry.build(stackOf(app));
  },
}));
