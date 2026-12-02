import { join } from "node:path";
import { evaluate, generateLean, unknownRoleFindings } from "@proofgate-cdk/core";
import type {
  ProofGateConfig,
  ResourceKind,
  ResourceModel,
  StackModel,
  StatementModel,
} from "@proofgate-cdk/model";
import { describe, expect, it } from "vitest";
import { tsVerdict } from "./support/compare.js";
import { readConfig } from "./support/config.js";
import { type BatchCase, runBatch } from "./support/lean-batch.js";
import { oracleUnknownRoles, oracleVerdict } from "./support/oracle.js";
import { createRng, type Rng } from "./support/prng.js";

// spec proofgate-implicit-role-paths, Step 3 (task 5.3): generated models with role-bearing resources, on a separate random
// stream (seed xor STREAM). The independent oracle, the evaluator, and Lean must agree on every Case. No letter-case variants
// are generated (the evaluator ignores case on purpose; the oracle does not).
// 別の乱数ストリームで、リソース付きのモデルを作り、オラクル・評価器・Leanの一致を確かめます。
const STREAM = 0x1de57a7;
const cfg = readConfig();
const CASES = Math.min(cfg.cases, 600);
interface Kind {
  kind: ResourceKind;
  arn: (name: string) => string;
  all: string;
  actions: readonly string[];
  other: readonly string[];
}
const KINDS: readonly Kind[] = [
  {
    kind: "lambda-function",
    arn: (n) => `arn:aws:lambda:us-east-1:123456789012:function:${n}`,
    all: "arn:aws:lambda:*:*:*",
    actions: [
      "lambda:UpdateFunctionCode",
      "lambda:UpdateFunctionConfiguration",
      "lambda:UpdateFunction*",
      "lambda:*",
    ],
    other: ["lambda:InvokeFunction", "lambda:GetFunction", "codebuild:StartBuild"],
  },
  {
    kind: "codebuild-project",
    arn: (n) => `arn:aws:codebuild:us-east-1:123456789012:project/${n}`,
    all: "arn:aws:codebuild:*:*:*",
    actions: [
      "codebuild:StartBuild",
      "codebuild:StartBuildBatch",
      "codebuild:Start*",
      "codebuild:*",
    ],
    other: ["codebuild:BatchGetProjects", "lambda:UpdateFunctionCode"],
  },
  {
    kind: "stepfunctions-state-machine",
    arn: (n) => `arn:aws:states:us-east-1:123456789012:stateMachine:${n}`,
    all: "arn:aws:states:*:*:*",
    actions: ["states:UpdateStateMachine", "states:Update*", "states:*"],
    other: ["states:StartExecution", "lambda:UpdateFunctionCode"],
  },
];
// spec proofgate-coverage-expansion, Step 1: the new kinds, on their own stream (STREAM_COVERAGE) so that the Cases of the
// first stream do not change. The ARNs follow the Service Authorization Reference (App Runner adds a service ID, Batch may
// add a revision).
// 新しい種類は別の乱数ストリームで作ります。最初のストリームのCaseは変わりません。
const STREAM_COVERAGE = 0xc0ffe11;
const COVERAGE_KINDS: readonly Kind[] = [
  {
    kind: "ec2-instance",
    arn: (n) => `arn:aws:ec2:us-east-1:123456789012:instance/${n}`,
    all: "arn:aws:ec2:*:*:*",
    actions: [
      "ssm:SendCommand",
      "ssm:StartSession",
      "ec2:ModifyInstanceAttribute",
      "ec2-instance-connect:SendSSHPublicKey",
      "ssm:*",
    ],
    other: ["ec2:DescribeInstances", "ssm:GetParameter", "ecs:ExecuteCommand"],
  },
  {
    kind: "ec2-launch-template",
    arn: (n) => `arn:aws:ec2:us-east-1:123456789012:launch-template/${n}`,
    all: "arn:aws:ec2:*:*:launch-template/*",
    actions: ["ec2:CreateLaunchTemplateVersion", "ec2:CreateLaunchTemplate*", "ec2:*"],
    other: ["ec2:ModifyLaunchTemplate", "ec2:DescribeLaunchTemplates"],
  },
  {
    kind: "ecs-task",
    arn: (n) => `arn:aws:ecs:us-east-1:123456789012:task/cluster-a/${n}`,
    all: "arn:aws:ecs:*:*:task/*",
    actions: ["ecs:ExecuteCommand", "ecs:Execute*", "ecs:*"],
    other: ["ecs:DescribeTasks", "ecs:RunTask"],
  },
  {
    kind: "sagemaker-notebook-instance",
    arn: (n) => `arn:aws:sagemaker:us-east-1:123456789012:notebook-instance/${n}`,
    all: "arn:aws:sagemaker:*:*:*",
    actions: [
      "sagemaker:CreatePresignedNotebookInstanceUrl",
      "sagemaker:UpdateNotebookInstance",
      "sagemaker:*",
    ],
    other: ["sagemaker:DescribeNotebookInstance", "sagemaker:StopNotebookInstance"],
  },
  {
    kind: "apprunner-service",
    arn: (n) => `arn:aws:apprunner:us-east-1:123456789012:service/${n}/0123abcd`,
    all: "arn:aws:apprunner:*:*:service/*",
    actions: ["apprunner:UpdateService", "apprunner:Update*", "apprunner:*"],
    other: ["apprunner:DescribeService", "apprunner:PauseService"],
  },
  {
    kind: "batch-job-definition",
    arn: (n) => `arn:aws:batch:us-east-1:123456789012:job-definition/${n}:3`,
    all: "arn:aws:batch:*:*:job-definition/*",
    actions: ["batch:SubmitJob", "batch:Submit*", "batch:*"],
    other: ["batch:DescribeJobs", "batch:RegisterJobDefinition"],
  },
  {
    kind: "agentcore-runtime",
    arn: (n) => `arn:aws:bedrock-agentcore:us-east-1:123456789012:runtime/${n}`,
    all: "arn:aws:bedrock-agentcore:*:*:runtime/*",
    actions: ["bedrock-agentcore:InvokeAgentRuntimeCommand", "bedrock-agentcore:*"],
    other: ["bedrock-agentcore:InvokeAgentRuntime", "bedrock-agentcore:GetAgentRuntime"],
  },
  {
    kind: "agentcore-code-interpreter",
    arn: (n) => `arn:aws:bedrock-agentcore:us-east-1:123456789012:code-interpreter-custom/${n}`,
    all: "arn:aws:bedrock-agentcore:*:*:code-interpreter-custom/*",
    actions: ["bedrock-agentcore:InvokeCodeInterpreter", "bedrock-agentcore:Invoke*"],
    other: ["bedrock-agentcore:StartCodeInterpreterSession", "lambda:UpdateFunctionCode"],
  },
];
const NAMES = ["fn-a", "fn-b", "fn-c"];
function resourcePattern(
  rng: Rng,
  k: Kind,
  kinds: readonly Kind[],
  resources: readonly ResourceModel[],
): string {
  const target = rng.pick(resources);
  const name = target.name ?? `_generated_${target.logicalId}`;
  const own = kinds.find((x) => x.kind === target.kind) ?? k;
  return rng.pick([
    "*",
    own.arn(name),
    own.arn(rng.pick(NAMES)),
    own.arn(`${name.slice(0, 3)}*`),
    own.arn(`${name.slice(0, -1)}?`),
    own.arn("*"),
    own.all,
    k.arn(rng.pick(NAMES)),
    "arn:aws:s3:::fn-a",
    name,
  ]);
}
function buildCase(
  index: number,
  kinds: readonly Kind[] = KINDS,
  stream: number = STREAM,
): {
  model: StackModel;
  config: ProofGateConfig;
  hasUnknown: boolean;
} {
  const rng = createRng(cfg.seed ^ stream, index);
  const roleIds = ["RoleA", "RoleB", "RoleC"].slice(0, rng.int(2, 3));
  const resources: ResourceModel[] = Array.from({ length: rng.int(0, 3) }, (_, i) => {
    const k = rng.pick(kinds);
    const named = rng.chance(0.6);
    const unknownName = !named && rng.chance(0.15);
    const unknownRole = rng.chance(0.2);
    return {
      logicalId: `Res${i}`,
      kind: k.kind,
      ...(named ? { name: rng.pick(NAMES) } : {}),
      ...(unknownName ? { nameUnknown: true } : {}),
      ...(unknownRole
        ? { roleUnknown: true }
        : { roleLogicalId: rng.chance(0.1) ? "Missing" : rng.pick(roleIds) }),
      sourcePath: `Resources.Res${i}.Properties.Role`,
    };
  });
  const roles = roleIds.map((id) => {
    const statements: StatementModel[] = [];
    if (rng.chance(0.6)) {
      statements.push({
        effect: "Allow",
        actions: [
          rng.pick([
            "s3:GetObject",
            "s3:GetObjectVersion",
            "s3:PutObject",
            "s3:ListBucket",
            "s3:*",
          ]),
        ],
        resources: [
          rng.pick([
            "arn:aws:s3:::protected-bucket/*",
            "arn:aws:s3:::protected-bucket",
            "arn:aws:s3:::other/*",
            "arn:aws:s3:::*",
          ]),
        ],
        sourcePath: `Resources.${id}.Properties.Policies[0].PolicyDocument.Statement[0]`,
      });
    }
    for (let i = rng.int(0, 2); i > 0 && resources.length > 0; i--) {
      const k = rng.pick(kinds);
      const action = rng.chance(0.75) ? rng.pick(k.actions) : rng.pick(k.other);
      statements.push({
        effect: "Allow",
        actions: [action],
        resources: Array.from({ length: rng.int(1, 2) }, () =>
          resourcePattern(rng, k, kinds, resources),
        ),
        sourcePath: `Resources.${id}.Properties.Policies[0].PolicyDocument.Statement[${statements.length}]`,
      });
    }
    if (statements.length === 0) {
      statements.push({
        effect: "Allow",
        actions: ["logs:PutLogEvents"],
        resources: ["*"],
        sourcePath: `Resources.${id}.Properties.Policies[0].PolicyDocument.Statement[0]`,
      });
    }
    return {
      logicalId: id,
      roleName: `role-${id.toLowerCase()}`,
      trustServices: ["ecs-tasks.amazonaws.com"],
      statements,
    };
  });
  const config: ProofGateConfig = {
    protectedBucketArns: ["arn:aws:s3:::protected-bucket"],
    ...(rng.chance(0.15) ? { allowedPassRoleTargets: [rng.pick(roleIds)] } : {}),
  };
  const model: StackModel = { version: "1", roles, ...(resources.length > 0 ? { resources } : {}) };
  return { model, config, hasUnknown: resources.some((r) => r.roleUnknown === true) };
}

const STREAMS: readonly [string, readonly Kind[], number][] = [
  ["paths without iam:PassRole (generated, separate stream)", KINDS, STREAM],
  [
    "paths without iam:PassRole, coverage-expansion kinds (generated, own stream)",
    COVERAGE_KINDS,
    STREAM_COVERAGE,
  ],
];
describe.each(STREAMS)("%s", (_title, kinds, stream) => {
  const cases = Array.from({ length: CASES }, (_, index) => ({
    index,
    ...buildCase(index, kinds, stream),
  }));
  it("the oracle and the evaluator agree on every Case, in both verdicts", () => {
    const seen = new Set<string>();
    for (const c of cases) {
      if (cfg.only !== undefined && cfg.only !== c.index) continue;
      const oracle = oracleVerdict(c.model, c.config);
      seen.add(oracle);
      expect(tsVerdict(evaluate(c.model, c.config)), `case ${c.index}`).toBe(oracle);
      expect(unknownRoleFindings(c.model, c.config).length, `case ${c.index} unknown`).toBe(
        oracleUnknownRoles(c.model).length,
      );
    }
    expect([...seen].sort()).toEqual(["safe", "unsafe"]);
  });
  it("reaches both a finding and a rejection for an unknown role", () => {
    expect(cases.some((c) => oracleUnknownRoles(c.model).length > 0)).toBe(true);
    expect(cases.some((c) => c.hasUnknown && oracleUnknownRoles(c.model).length === 0)).toBe(true);
  });
  it("Lean agrees with the evaluator on every Case, in one launch", () => {
    const batch: BatchCase[] = cases.map((c) => ({
      id: c.index,
      model: c.model,
      config: c.config,
      ts: tsVerdict(evaluate(c.model, c.config)),
    }));
    const result = runBatch(batch, generateLean, {
      leanDirectory: join(process.cwd(), "packages/cdk-plugin/lean"),
    });
    expect(result.failed.size).toBe(0);
    for (const b of batch) expect(result.verdicts.get(b.id), String(b.id)).toBe(b.ts);
  }, 300_000);
});
