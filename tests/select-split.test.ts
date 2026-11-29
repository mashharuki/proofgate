import { evaluate } from "@proofgate-cdk/core";
import { extractStack } from "@proofgate-cdk/extractor";
import { describe, expect, it } from "vitest";

// Fn::Select and Fn::Split in a Resource (found by the scale evaluation of 2026-11-29): the Step Functions task `EcsRunTask`
// makes CDK write the Resource of `ecs:RunTask` as a Join of Selects of Splits of `Ref` of the task definition. Until 1.3.2 that
// rejected the whole stack with PG-IAM-003. The resolver reads a part that it cannot know, but that certainly exists, as `*`
// (design 3 of spec proofgate-cdk-construct-support): a larger set, so it can only add findings.
// Fn::SelectとFn::SplitをResourceで読みます。EcsRunTaskのResourceが、スタック全体をPG-IAM-003にしていました。
type Json = Record<string, unknown>;
const select = (index: unknown, list: unknown) => ({ "Fn::Select": [index, list] });
const split = (delimiter: string, source: unknown) => ({ "Fn::Split": [delimiter, source] });
const join = (...parts: unknown[]) => ({ "Fn::Join": ["", parts] });
const lambdaTrust = {
  Statement: [
    { Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" },
  ],
};
const statesTrust = {
  Statement: [
    { Effect: "Allow", Principal: { Service: "states.amazonaws.com" }, Action: "sts:AssumeRole" },
  ],
};
/** One role with one statement; `extra` adds resources to the template. */
function template(resource: unknown, extra: Record<string, Json> = {}, action = "s3:GetObject") {
  return {
    Resources: {
      Reader: {
        Type: "AWS::IAM::Role",
        Properties: {
          AssumeRolePolicyDocument: lambdaTrust,
          Policies: [
            {
              PolicyName: "p",
              PolicyDocument: {
                Statement: [{ Effect: "Allow", Action: action, Resource: resource }],
              },
            },
          ],
        },
      },
      ...extra,
    },
  };
}
const resourcesOf = (resource: unknown, extra: Record<string, Json> = {}, action?: string) => {
  const result = extractStack(template(resource, extra, action));
  return {
    unsupported: result.unsupported,
    resources: result.model?.roles[0]?.statements[0]?.resources,
  };
};
const taskDefinition = { Type: "AWS::ECS::TaskDefinition", Properties: {} };
/** The Resource that CDK 2.277 writes for `ecs:RunTask` of an `EcsRunTask` (copied from a synthesized template). */
const ecsRunTaskResource = (id: string) => {
  const arn = (i: number) => select(i, split(":", { Ref: id }));
  const part = (i: number) => select(i, split("/", arn(5)));
  return join(
    "arn:",
    arn(1),
    ":",
    arn(2),
    ":",
    arn(3),
    ":",
    arn(4),
    ":",
    part(0),
    "/",
    part(1),
    ":*",
  );
};

describe("Fn::Select of Fn::Split in a Resource", () => {
  it("reads the Resource of an EcsRunTask as the ARN pattern of task definitions, for every partition", () => {
    const { unsupported, resources } = resourcesOf(
      ecsRunTaskResource("Task"),
      { Task: taskDefinition },
      "ecs:RunTask",
    );
    expect(unsupported).toEqual([]);
    expect([...(resources ?? [])].sort()).toEqual([
      "arn:aws-cn:ecs:*:*:task-definition/*:*",
      "arn:aws-us-gov:ecs:*:*:task-definition/*:*",
      "arn:aws:ecs:*:*:task-definition/*:*",
    ]);
  });
  it("computes a Select of a Split of a literal exactly", () => {
    const { unsupported, resources } = resourcesOf(
      join("arn:aws:s3:::", select(1, split("-", "x-y-z")), "/*"),
    );
    expect(unsupported).toEqual([]);
    expect(resources).toEqual(["arn:aws:s3:::y/*"]);
  });
  it("reads the item of a literal list", () => {
    const { resources } = resourcesOf(join("arn:aws:s3:::", select("1", ["a", "b", "c"]), "/*"));
    expect(resources).toEqual(["arn:aws:s3:::b/*"]);
  });
  it("reads a part of a value that it cannot know, but that exists, as `*` (a larger set)", () => {
    const queue = { Type: "AWS::SQS::Queue", Properties: {} };
    const { unsupported, resources } = resourcesOf(
      join("arn:aws:s3:::", select(2, split(":", { Ref: "Queue" })), "/*"),
      { Queue: queue },
    );
    expect(unsupported).toEqual([]);
    expect(resources).toEqual(["arn:aws:s3:::*/*"]);
  });
  it("does not read a part of a parameter (a value that may not exist)", () => {
    const { unsupported, resources } = resourcesOf(
      join("arn:aws:s3:::", select(0, split(":", { Ref: "SomeParameter" })), "/*"),
    );
    expect(resources).toBeUndefined();
    expect(unsupported).toContainEqual(
      expect.objectContaining({
        reason: "Action and Resource must be literal strings or arrays of strings",
      }),
    );
  });
  it("does not read an index that the literal value does not have", () => {
    expect(resourcesOf(select(5, split("-", "x-y-z"))).resources).toBeUndefined();
    expect(resourcesOf(select(-1, ["a"])).resources).toBeUndefined();
    expect(resourcesOf(select("one", ["a"])).resources).toBeUndefined();
    expect(resourcesOf(select(1, ["a"])).resources).toBeUndefined();
  });
  it("does not read a Split without a Select, or an empty delimiter", () => {
    expect(resourcesOf(split(":", "a:b")).resources).toBeUndefined();
    expect(resourcesOf(select(0, split("", "ab"))).resources).toBeUndefined();
    expect(resourcesOf(select(0, { "Fn::GetAZs": "" })).resources).toBeUndefined();
  });
  it("only adds findings: a Select of a Split of an unknown value reads as `*`, and the role reaches the protected bucket", () => {
    const queue = { Type: "AWS::SQS::Queue", Properties: {} };
    const dev = {
      Type: "AWS::IAM::Role",
      Properties: {
        AssumeRolePolicyDocument: lambdaTrust,
        Policies: [
          {
            PolicyName: "p",
            PolicyDocument: {
              Statement: [
                { Effect: "Allow", Action: "iam:PassRole", Resource: "*" },
                { Effect: "Allow", Action: "lambda:CreateFunction", Resource: "*" },
              ],
            },
          },
        ],
      },
    };
    const result = extractStack(
      template(join("arn:aws:s3:::", select(0, split(":", { Ref: "Queue" })), "/key"), {
        Queue: queue,
        Dev: dev,
      }),
    );
    expect(result.unsupported).toEqual([]);
    const findings = evaluate(result.model as NonNullable<typeof result.model>, {
      protectedBucketArns: ["arn:aws:s3:::protected"],
    });
    expect(findings.map((f) => `${f.principalLogicalId}>${f.targetRoleLogicalId}`)).toEqual([
      "Dev>Reader",
    ]);
  });
});

describe("a stack with an EcsRunTask is evaluated, not rejected", () => {
  // The stack of the scale evaluation in miniature: a state machine role with the EcsRunTask Resource, a data role that the
  // developer role can pass, and the developer role itself.
  const stack = (passRole: boolean) => ({
    Resources: {
      Task: taskDefinition,
      FlowRole: {
        Type: "AWS::IAM::Role",
        Properties: {
          AssumeRolePolicyDocument: statesTrust,
          Policies: [
            {
              PolicyName: "p",
              PolicyDocument: {
                Statement: [
                  { Effect: "Allow", Action: "ecs:RunTask", Resource: ecsRunTaskResource("Task") },
                ],
              },
            },
          ],
        },
      },
      DataRole: {
        Type: "AWS::IAM::Role",
        Properties: {
          RoleName: "data-role",
          AssumeRolePolicyDocument: lambdaTrust,
          Policies: [
            {
              PolicyName: "p",
              PolicyDocument: {
                Statement: [
                  { Effect: "Allow", Action: "s3:GetObject", Resource: "arn:aws:s3:::protected/*" },
                ],
              },
            },
          ],
        },
      },
      DevRole: {
        Type: "AWS::IAM::Role",
        Properties: {
          AssumeRolePolicyDocument: statesTrust,
          Policies: [
            {
              PolicyName: "p",
              PolicyDocument: {
                Statement: [
                  ...(passRole
                    ? [
                        {
                          Effect: "Allow",
                          Action: "iam:PassRole",
                          Resource: "arn:aws:iam::*:role/data-role",
                        },
                      ]
                    : []),
                  { Effect: "Allow", Action: "lambda:CreateFunction", Resource: "*" },
                ],
              },
            },
          ],
        },
      },
    },
  });
  const config = { protectedBucketArns: ["arn:aws:s3:::protected"] };
  it("reads the whole stack (no PG-IAM-003 for the state machine)", () => {
    const result = extractStack(stack(true));
    expect(result.unsupported).toEqual([]);
    expect(result.model?.roles).toHaveLength(3);
  });
  it("finds the PassRole path that the same stack has", () => {
    const result = extractStack(stack(true));
    const findings = evaluate(result.model as NonNullable<typeof result.model>, config);
    expect(findings.map((f) => `${f.principalLogicalId}>${f.targetRoleLogicalId}`)).toEqual([
      "DevRole>DataRole",
    ]);
  });
  it("accepts the stack without the path", () => {
    const result = extractStack(stack(false));
    expect(evaluate(result.model as NonNullable<typeof result.model>, config)).toEqual([]);
  });
});
