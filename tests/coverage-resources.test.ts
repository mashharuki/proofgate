import { evaluate, unknownRoleFindings } from "@proofgate-cdk/core";
import { extractStack } from "@proofgate-cdk/extractor";
import type { ProofGateConfig, ResourceModel, StackModel } from "@proofgate-cdk/model";
import { describe, expect, it } from "vitest";
import { oracleUnknownRoles, oracleVerdict } from "./pbt/support/oracle.js";

// spec proofgate-coverage-expansion, Step 1 (design sections 1 to 3): more resource types that run as a role (EC2, ECS,
// SageMaker, App Runner, Batch, Bedrock AgentCore). The extractor rows check how the role is found; the evaluator rows check
// the ARN shapes against the independent oracle.
// ロールで動くリソースの種類を増やします。抽出器の行はロールの見つけ方を、評価器の行はARNの形をオラクルと比べて確かめます。

type Json = Record<string, unknown>;
const trust = (service: string) => ({
  Statement: [{ Effect: "Allow", Principal: { Service: service }, Action: "sts:AssumeRole" }],
});
const role = (service: string, extra: Json = {}): Json => ({
  Type: "AWS::IAM::Role",
  Properties: {
    AssumeRolePolicyDocument: trust(service),
    Policies: [
      {
        PolicyName: "p",
        PolicyDocument: {
          Statement: [{ Effect: "Allow", Action: "s3:GetObject", Resource: "arn:aws:s3:::b/*" }],
        },
      },
    ],
    ...extra,
  },
});
const getAtt = (id: string, attribute = "Arn") => ({ "Fn::GetAtt": [id, attribute] });
const ref = (id: string) => ({ Ref: id });
const profile = (roles: unknown[], extra: Json = {}): Json => ({
  Type: "AWS::IAM::InstanceProfile",
  Properties: { Roles: roles, ...extra },
});
const of = (type: string, properties: Json): Json => ({ Type: type, Properties: properties });

const resourcesOf = (resources: Record<string, Json>): readonly ResourceModel[] => {
  const result = extractStack({
    Resources: {
      HostRole: role("ec2.amazonaws.com", { RoleName: "host-role" }),
      TaskRole: role("ecs-tasks.amazonaws.com"),
      ...resources,
    },
  });
  expect(result.unsupported).toEqual([]);
  return result.model?.resources ?? [];
};
const only = (resources: Record<string, Json>): ResourceModel | undefined => {
  const found = resourcesOf(resources);
  expect(found.length).toBeLessThanOrEqual(1);
  return found[0];
};

describe("EC2 instances: the role of the instance profile", () => {
  it("reads IamInstanceProfile as a Ref of a profile of the template (the CDK form)", () => {
    expect(
      only({
        Profile: profile([ref("HostRole")]),
        Host: of("AWS::EC2::Instance", { IamInstanceProfile: ref("Profile") }),
      }),
    ).toEqual({
      logicalId: "Host",
      kind: "ec2-instance",
      roleLogicalId: "HostRole",
      sourcePath: "Resources.Host.Properties.IamInstanceProfile",
    });
  });
  it("reads a literal profile name, and a profile whose role is a literal role name", () => {
    const entry = only({
      Profile: profile(["host-role"], { InstanceProfileName: "host-profile" }),
      Host: of("AWS::EC2::Instance", { IamInstanceProfile: "host-profile" }),
    });
    expect(entry?.roleLogicalId).toBe("HostRole");
  });
  it("reads the opaque name of a profile without InstanceProfileName", () => {
    const entry = only({
      Profile: profile([ref("HostRole")]),
      Host: of("AWS::EC2::Instance", { IamInstanceProfile: "_generated_Profile" }),
    });
    expect(entry?.roleLogicalId).toBe("HostRole");
  });
  it("leaves out an instance without an instance profile (no role credentials)", () => {
    expect(only({ Host: of("AWS::EC2::Instance", { InstanceType: "t3.micro" }) })).toBeUndefined();
  });
  for (const [name, value] of [
    ["a profile outside the template", "some-other-profile"],
    ["a parameter", ref("ProfileParameter")],
    ["an import", { "Fn::ImportValue": "profile" }],
    ["a Ref of a resource that is not a profile", ref("HostRole")],
  ] as const) {
    it(`marks the role unknown for ${name}`, () => {
      const entry = only({
        Profile: profile([ref("HostRole")]),
        Host: of("AWS::EC2::Instance", { IamInstanceProfile: value }),
      });
      expect(entry?.roleUnknown).toBe(true);
      expect(entry?.roleLogicalId).toBeUndefined();
    });
  }
});

describe("EC2 launch templates", () => {
  const template = (iamInstanceProfile: unknown) =>
    of("AWS::EC2::LaunchTemplate", {
      LaunchTemplateData: { IamInstanceProfile: iamInstanceProfile },
    });
  it("reads IamInstanceProfile.Arn as GetAtt Arn of a profile (the CDK form)", () => {
    expect(
      only({ Profile: profile([ref("HostRole")]), T: template({ Arn: getAtt("Profile") }) }),
    ).toEqual({
      logicalId: "T",
      kind: "ec2-launch-template",
      roleLogicalId: "HostRole",
      sourcePath: "Resources.T.Properties.LaunchTemplateData.IamInstanceProfile",
    });
  });
  it("reads IamInstanceProfile.Name and a literal profile ARN", () => {
    const named = { Profile: profile([ref("HostRole")], { InstanceProfileName: "p1" }) };
    expect(only({ ...named, T: template({ Name: ref("Profile") }) })?.roleLogicalId).toBe(
      "HostRole",
    );
    expect(
      only({ ...named, T: template({ Arn: "arn:aws:iam::123456789012:instance-profile/p1" }) })
        ?.roleLogicalId,
    ).toBe("HostRole");
  });
  it("leaves out a launch template without an instance profile", () => {
    expect(
      only({ T: of("AWS::EC2::LaunchTemplate", { LaunchTemplateData: { ImageId: "ami-1" } }) }),
    ).toBeUndefined();
  });
  it("marks the role unknown for both Arn and Name, or LaunchTemplateData as an intrinsic", () => {
    const base = { Profile: profile([ref("HostRole")]) };
    expect(
      only({ ...base, T: template({ Arn: getAtt("Profile"), Name: ref("Profile") }) })?.roleUnknown,
    ).toBe(true);
    expect(
      only({
        ...base,
        T: of("AWS::EC2::LaunchTemplate", { LaunchTemplateData: { "Fn::If": ["C", {}, {}] } }),
      })?.roleUnknown,
    ).toBe(true);
  });
});

describe("ECS task definitions and Batch job definitions", () => {
  it("reads TaskRoleArn; the task name is unknown (the ARN holds a cluster and a task ID)", () => {
    expect(
      only({ Task: of("AWS::ECS::TaskDefinition", { TaskRoleArn: getAtt("TaskRole") }) }),
    ).toEqual({
      logicalId: "Task",
      kind: "ecs-task",
      nameUnknown: true,
      roleLogicalId: "TaskRole",
      sourcePath: "Resources.Task.Properties.TaskRoleArn",
    });
  });
  it("marks a task definition without a task role unknown (a container on EC2 can reach the instance role)", () => {
    expect(only({ Task: of("AWS::ECS::TaskDefinition", {}) })?.roleUnknown).toBe(true);
  });
  it("reads ContainerProperties.JobRoleArn and the job definition name", () => {
    expect(
      only({
        Job: of("AWS::Batch::JobDefinition", {
          JobDefinitionName: "nightly",
          ContainerProperties: { JobRoleArn: getAtt("TaskRole") },
        }),
      }),
    ).toEqual({
      logicalId: "Job",
      kind: "batch-job-definition",
      name: "nightly",
      roleLogicalId: "TaskRole",
      sourcePath: "Resources.Job.Properties.ContainerProperties.JobRoleArn",
    });
  });
  it("marks a job definition unknown without a job role, or with roles in EcsProperties or NodeProperties", () => {
    expect(
      only({ Job: of("AWS::Batch::JobDefinition", { ContainerProperties: {} }) })?.roleUnknown,
    ).toBe(true);
    for (const key of ["EcsProperties", "NodeProperties", "EksProperties"]) {
      expect(
        only({
          Job: of("AWS::Batch::JobDefinition", {
            ContainerProperties: { JobRoleArn: getAtt("TaskRole") },
            [key]: {},
          }),
        })?.roleUnknown,
        key,
      ).toBe(true);
    }
  });
});

describe("SageMaker notebooks, App Runner services, and Bedrock AgentCore", () => {
  it("reads the role and the name of each type", () => {
    const found = resourcesOf({
      Nb: of("AWS::SageMaker::NotebookInstance", {
        NotebookInstanceName: "analysis",
        RoleArn: getAtt("TaskRole"),
      }),
      Web: of("AWS::AppRunner::Service", {
        ServiceName: "web-app",
        InstanceConfiguration: { InstanceRoleArn: getAtt("TaskRole") },
      }),
      Rt: of("AWS::BedrockAgentCore::Runtime", {
        AgentRuntimeName: "a",
        RoleArn: getAtt("TaskRole"),
      }),
      Ci: of("AWS::BedrockAgentCore::CodeInterpreterCustom", {
        Name: "c",
        ExecutionRoleArn: getAtt("TaskRole"),
      }),
    });
    expect(found.map((r) => [r.logicalId, r.kind, r.name, r.nameUnknown, r.roleLogicalId])).toEqual(
      [
        ["Ci", "agentcore-code-interpreter", undefined, true, "TaskRole"],
        ["Nb", "sagemaker-notebook-instance", "analysis", undefined, "TaskRole"],
        ["Rt", "agentcore-runtime", undefined, true, "TaskRole"],
        ["Web", "apprunner-service", "web-app", undefined, "TaskRole"],
      ],
    );
  });
  it("leaves out each type when its role property is absent (no role credentials)", () => {
    expect(
      resourcesOf({
        Web: of("AWS::AppRunner::Service", { ServiceName: "web-app" }),
        Ci: of("AWS::BedrockAgentCore::CodeInterpreterCustom", { Name: "c" }),
      }),
    ).toEqual([]);
  });
  it("marks the role unknown when the role property is a parameter", () => {
    expect(
      only({ Nb: of("AWS::SageMaker::NotebookInstance", { RoleArn: ref("RoleParameter") }) })
        ?.roleUnknown,
    ).toBe(true);
  });
});

describe("the resolver is unchanged for the new types (Ref and GetAtt still read as *)", () => {
  it("keeps * for a Ref of an instance and GetAtt Arn of a notebook", () => {
    const result = extractStack({
      Resources: {
        Profile: profile([ref("Host")]),
        Host: role("ec2.amazonaws.com"),
        I: of("AWS::EC2::Instance", { IamInstanceProfile: ref("Profile") }),
        Nb: of("AWS::SageMaker::NotebookInstance", { RoleArn: getAtt("Host") }),
        Dev: role("ec2.amazonaws.com", {
          Policies: [
            {
              PolicyName: "p",
              PolicyDocument: {
                Statement: [
                  { Effect: "Allow", Action: "ssm:SendCommand", Resource: ref("I") },
                  {
                    Effect: "Allow",
                    Action: "sagemaker:UpdateNotebookInstance",
                    Resource: getAtt("Nb", "NotebookInstanceArn"),
                  },
                ],
              },
            },
          ],
        }),
      },
    });
    expect(result.unsupported).toEqual([]);
    const dev = result.model?.roles.find((r) => r.logicalId === "Dev");
    expect(dev?.statements.map((s) => s.resources)).toEqual([["*"], ["*"]]);
  });
});

// ----------------------------------------------------------------------------------------------------------------
// The evaluator against the independent oracle, on the ARN shapes of the new kinds.
const config: ProofGateConfig = { protectedBucketArns: ["arn:aws:s3:::protected-bucket"] };
const modelWith = (resource: ResourceModel, action: string, resources: string[]): StackModel => ({
  version: "1",
  resources: [resource],
  roles: [
    {
      logicalId: "Data",
      roleName: "data-role",
      trustServices: ["ecs-tasks.amazonaws.com"],
      statements: [
        {
          effect: "Allow",
          actions: ["s3:GetObject"],
          resources: ["arn:aws:s3:::protected-bucket/*"],
          sourcePath: "Resources.Data.Properties.Policies[0].PolicyDocument.Statement[0]",
        },
      ],
    },
    {
      logicalId: "Dev",
      roleName: "dev-role",
      trustServices: ["ec2.amazonaws.com"],
      statements: [
        {
          effect: "Allow",
          actions: [action],
          resources,
          sourcePath: "Resources.Dev.Properties.Policies[0].PolicyDocument.Statement[0]",
        },
      ],
    },
  ],
});
const resource = (
  kind: ResourceModel["kind"],
  name: Partial<ResourceModel> = {},
): ResourceModel => ({
  logicalId: "R",
  kind,
  roleLogicalId: "Data",
  sourcePath: "Resources.R.Properties.Role",
  ...name,
});
type Row = readonly [string, ResourceModel, string, string, "safe" | "unsafe"];
const ROWS: readonly Row[] = [
  ["SendCommand on *", resource("ec2-instance"), "ssm:SendCommand", "*", "unsafe"],
  [
    "SendCommand on every instance",
    resource("ec2-instance"),
    "ssm:SendCommand",
    "arn:aws:ec2:*:*:instance/*",
    "unsafe",
  ],
  [
    "SendCommand on a document only",
    resource("ec2-instance"),
    "ssm:SendCommand",
    "arn:aws:ssm:*:*:document/AWS-RunShellScript",
    "safe",
  ],
  [
    "SendCommand on one literal instance ID (not the opaque name)",
    resource("ec2-instance"),
    "ssm:SendCommand",
    "arn:aws:ec2:us-east-1:123456789012:instance/i-0abc",
    "safe",
  ],
  [
    "a read action on every instance",
    resource("ec2-instance"),
    "ec2:DescribeInstances",
    "*",
    "safe",
  ],
  [
    "StartSession on every instance",
    resource("ec2-instance"),
    "ssm:StartSession",
    "arn:aws:ec2:*:*:instance/*",
    "unsafe",
  ],
  [
    "SendSSHPublicKey",
    resource("ec2-instance"),
    "ec2-instance-connect:SendSSHPublicKey",
    "*",
    "unsafe",
  ],
  [
    "ModifyInstanceAttribute",
    resource("ec2-instance"),
    "ec2:ModifyInstanceAttribute",
    "*",
    "unsafe",
  ],
  [
    "CreateLaunchTemplateVersion on every template",
    resource("ec2-launch-template"),
    "ec2:CreateLaunchTemplateVersion",
    "arn:aws:ec2:*:*:launch-template/*",
    "unsafe",
  ],
  [
    "CreateLaunchTemplateVersion on instances only",
    resource("ec2-launch-template"),
    "ec2:CreateLaunchTemplateVersion",
    "arn:aws:ec2:*:*:instance/*",
    "safe",
  ],
  [
    "ExecuteCommand on every task of a cluster",
    resource("ecs-task", { nameUnknown: true }),
    "ecs:ExecuteCommand",
    "arn:aws:ecs:*:*:task/cluster-a/*",
    "unsafe",
  ],
  [
    "ExecuteCommand on the cluster only",
    resource("ecs-task", { nameUnknown: true }),
    "ecs:ExecuteCommand",
    "arn:aws:ecs:*:*:cluster/cluster-a",
    "safe",
  ],
  [
    "CreatePresignedNotebookInstanceUrl on the notebook",
    resource("sagemaker-notebook-instance", { name: "analysis" }),
    "sagemaker:CreatePresignedNotebookInstanceUrl",
    "arn:aws:sagemaker:*:*:notebook-instance/analysis",
    "unsafe",
  ],
  [
    "UpdateNotebookInstance on another notebook",
    resource("sagemaker-notebook-instance", { name: "analysis" }),
    "sagemaker:UpdateNotebookInstance",
    "arn:aws:sagemaker:*:*:notebook-instance/other",
    "safe",
  ],
  [
    "UpdateService on the service with its ID",
    resource("apprunner-service", { name: "web-app" }),
    "apprunner:UpdateService",
    "arn:aws:apprunner:us-east-1:123456789012:service/web-app/0123abcd",
    "unsafe",
  ],
  [
    "UpdateService on the name with any ID",
    resource("apprunner-service", { name: "web-app" }),
    "apprunner:UpdateService",
    "arn:aws:apprunner:*:*:service/web-app/*",
    "unsafe",
  ],
  [
    "UpdateService on the name without an ID (no ARN of a service)",
    resource("apprunner-service", { name: "web-app" }),
    "apprunner:UpdateService",
    "arn:aws:apprunner:*:*:service/web-app",
    "safe",
  ],
  [
    "UpdateService on another service",
    resource("apprunner-service", { name: "web-app" }),
    "apprunner:UpdateService",
    "arn:aws:apprunner:*:*:service/other/*",
    "safe",
  ],
  [
    "SubmitJob on the job definition without revision",
    resource("batch-job-definition", { name: "nightly" }),
    "batch:SubmitJob",
    "arn:aws:batch:*:*:job-definition/nightly",
    "unsafe",
  ],
  [
    "SubmitJob on one revision",
    resource("batch-job-definition", { name: "nightly" }),
    "batch:SubmitJob",
    "arn:aws:batch:us-east-1:123456789012:job-definition/nightly:3",
    "unsafe",
  ],
  [
    "SubmitJob on a job queue only (literal account)",
    resource("batch-job-definition", { name: "nightly" }),
    "batch:SubmitJob",
    "arn:aws:batch:us-east-1:123456789012:job-queue/q",
    "safe",
  ],
  // Over-approximation: the revision is read as any run without a colon (real revisions are numbers), so with `*` in the
  // account a job-queue pattern can stand for `job-definition/nightly:job-queue/q`. More findings, never fewer.
  [
    "SubmitJob on a job queue with account * (over-approximation of the revision)",
    resource("batch-job-definition", { name: "nightly" }),
    "batch:SubmitJob",
    "arn:aws:batch:*:*:job-queue/q",
    "unsafe",
  ],
  [
    "SubmitJob on another definition with a revision",
    resource("batch-job-definition", { name: "nightly" }),
    "batch:SubmitJob",
    "arn:aws:batch:*:*:job-definition/nightly-2:1",
    "safe",
  ],
  [
    "InvokeAgentRuntimeCommand on every runtime",
    resource("agentcore-runtime", { nameUnknown: true }),
    "bedrock-agentcore:InvokeAgentRuntimeCommand",
    "arn:aws:bedrock-agentcore:*:*:runtime/*",
    "unsafe",
  ],
  [
    "InvokeAgentRuntime (no command) on every runtime",
    resource("agentcore-runtime", { nameUnknown: true }),
    "bedrock-agentcore:InvokeAgentRuntime",
    "*",
    "safe",
  ],
  [
    "InvokeCodeInterpreter on custom interpreters",
    resource("agentcore-code-interpreter", { nameUnknown: true }),
    "bedrock-agentcore:InvokeCodeInterpreter",
    "arn:aws:bedrock-agentcore:*:*:code-interpreter-custom/*",
    "unsafe",
  ],
  [
    "InvokeCodeInterpreter on the AWS-managed interpreter only",
    resource("agentcore-code-interpreter", { nameUnknown: true }),
    "bedrock-agentcore:InvokeCodeInterpreter",
    "arn:aws:bedrock-agentcore:*:aws:code-interpreter/aws.codeinterpreter.v1",
    "safe",
  ],
];

describe("the new ARN shapes: evaluator and independent oracle", () => {
  for (const [title, r, action, pattern, expected] of ROWS) {
    it(`${expected}: ${title}`, () => {
      const model = modelWith(r, action, [pattern]);
      expect(oracleVerdict(model, config)).toBe(expected);
      expect(evaluate(model, config).length > 0 ? "unsafe" : "safe").toBe(expected);
    });
  }
  it("rejects (PG-IAM-003) a task definition with an unknown role that a principal can exec into", () => {
    const model = modelWith(
      {
        logicalId: "T",
        kind: "ecs-task",
        nameUnknown: true,
        roleUnknown: true,
        sourcePath: "Resources.T.Properties.TaskRoleArn",
      },
      "ecs:ExecuteCommand",
      ["*"],
    );
    expect(unknownRoleFindings(model, config)).toHaveLength(1);
    expect(oracleUnknownRoles(model)).toHaveLength(1);
  });
});
