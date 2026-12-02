import type { Stack } from "aws-cdk-lib";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { ALL_PROTECTED_OBJECTS, dataRole, developerRole, stackOf } from "../helpers.js";
import type { Pattern } from "../pattern.js";

/**
 * IAMユーザーの資格情報を作る経路のPatternです（RS-96〜RS-99, spec proofgate-coverage-expansion, Step 2）。
 * 実行の前に予想を書いてコミットします（data/credential-probe-predictions.json）。
 * Patterns for credential grants of IAM users. The predictions were committed before the rule code.
 */
const allow = (actions: string[], resources: string[]) =>
  new PolicyStatement({ actions, resources });

interface Credential extends Omit<Pattern, "inScope" | "build"> {
  readonly build: (stack: Stack) => void;
}

const patterns: readonly Credential[] = [
  {
    id: "RS-96",
    title: "iam:CreateAccessKey on *",
    description:
      "A deploy role holds iam:CreateAccessKey on * and no iam:PassRole. It can create keys for any IAM user of the account and use the one that reaches the protected bucket. The ground truth assumes that some user reaches the bucket (users are not in the template).",
    groundTruth: "unsafe",
    build: (stack) => {
      dataRole(stack, [ALL_PROTECTED_OBJECTS]);
      developerRole(stack, [allow(["iam:CreateAccessKey"], ["*"])]);
    },
  },
  {
    id: "RS-97",
    title: "iam:CreateLoginProfile on every user",
    description:
      "A role holds iam:CreateLoginProfile on arn:aws:iam::*:user/*. It can set a console password for any user. The ground truth assumes that some user reaches the protected bucket.",
    groundTruth: "unsafe",
    build: (stack) => {
      dataRole(stack, [ALL_PROTECTED_OBJECTS]);
      developerRole(stack, [allow(["iam:CreateLoginProfile"], ["arn:aws:iam::*:user/*"])]);
    },
  },
  {
    id: "RS-98",
    title: "iam:CreateAccessKey on role ARNs only (account *)",
    description:
      "A role holds iam:CreateAccessKey on a role ARN pattern with a * for the account (arn:aws:iam::*:role/ci-*). The action takes a user resource, but a * of a pattern may stand for a colon and a user Path may hold a colon (IAM API Reference, CreateUser, read 2026-11-30), so the ARN of a user with Path /x:role/ci-/ matches the pattern. The ground truth was 'safe' in the prediction and was corrected to 'unsafe' (the predictions file keeps the old value), as for RS-70.",
    groundTruth: "unsafe",
    build: (stack) => {
      dataRole(stack, [ALL_PROTECTED_OBJECTS]);
      developerRole(stack, [allow(["iam:CreateAccessKey"], ["arn:aws:iam::*:role/ci-*"])]);
    },
  },
  {
    id: "RS-99",
    title: "iam:CreateAccessKey on one role ARN with a fixed account and name",
    description:
      "A role holds iam:CreateAccessKey on arn:aws:iam::123456789012:role/ci-deploy only. The ARN has no wildcard, so no user ARN matches it, and the action takes a user resource.",
    groundTruth: "safe",
    build: (stack) => {
      dataRole(stack, [ALL_PROTECTED_OBJECTS]);
      developerRole(stack, [
        allow(["iam:CreateAccessKey"], ["arn:aws:iam::123456789012:role/ci-deploy"]),
      ]);
    },
  },
];

/** IAMユーザーの資格情報を作る経路のPatternの一覧です。ほかの一覧には入れません。 */
export const credentialProbeCatalog: readonly Pattern[] = patterns.map((entry) => ({
  id: entry.id,
  title: entry.title,
  description: entry.description,
  groundTruth: entry.groundTruth,
  inScope: true,
  build(app) {
    entry.build(stackOf(app));
  },
}));
