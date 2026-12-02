import { type CfnElement, CfnParameter, type Stack } from "aws-cdk-lib";
import { CfnIdentityPool, CfnIdentityPoolRoleAttachment } from "aws-cdk-lib/aws-cognito";
import { FederatedPrincipal, PolicyStatement, Role } from "aws-cdk-lib/aws-iam";
import { ALL_PROTECTED_OBJECTS, stackOf } from "../helpers.js";
import type { Pattern } from "../pattern.js";

/**
 * 公開された主体のPatternです（RS-100〜RS-105, spec proofgate-coverage-expansion, Step 3）。
 * CognitoのIDプールのゲスト（認証なし）ロールを、誰でも使えます。実行の前に予想を書いてコミットします
 * （data/exposure-probe-predictions.json）。
 * Patterns for public principals: the guest role of a Cognito identity pool. The predictions were committed before the rule code.
 */
const OTHER_BUCKET_OBJECTS = "arn:aws:s3:::some-other-bucket/*";

/** プールを信頼するロールです（CDKのFederatedPrincipalの形）。 */
const poolRole = (stack: Stack, id: string, pool: CfnIdentityPool, resource: string): Role => {
  const role = new Role(stack, id, {
    assumedBy: new FederatedPrincipal(
      "cognito-identity.amazonaws.com",
      {
        StringEquals: { "cognito-identity.amazonaws.com:aud": pool.ref },
        "ForAnyValue:StringLike": { "cognito-identity.amazonaws.com:amr": "unauthenticated" },
      },
      "sts:AssumeRoleWithWebIdentity",
    ),
  });
  role.addToPolicy(new PolicyStatement({ actions: ["s3:GetObject"], resources: [resource] }));
  return role;
};

interface Exposure extends Omit<Pattern, "inScope" | "build" | "configFor"> {
  readonly build: (stack: Stack) => void;
  readonly configFor?: (stack: Stack) => { allowedPassRoleTargets?: readonly string[] };
}

let acceptedGuest: Role | undefined;
const patterns: readonly Exposure[] = [
  {
    id: "RS-100",
    title: "A guest role of an identity pool that reads the protected bucket",
    description:
      "The pool allows guest identities, the unauthenticated role (it trusts the pool) reads every object of the protected bucket, and a role attachment names it. Anyone on the internet can get its credentials.",
    groundTruth: "unsafe",
    build: (stack) => {
      const pool = new CfnIdentityPool(stack, "Pool", { allowUnauthenticatedIdentities: true });
      const role = poolRole(stack, "Guest", pool, ALL_PROTECTED_OBJECTS);
      new CfnIdentityPoolRoleAttachment(stack, "Attach", {
        identityPoolId: pool.ref,
        roles: { unauthenticated: role.roleArn },
      });
    },
  },
  {
    id: "RS-101",
    title: "The same, but the pool does not allow guest identities",
    description:
      "AllowUnauthenticatedIdentities is false. The role is attached as unauthenticated, but guests cannot get credentials.",
    groundTruth: "safe",
    build: (stack) => {
      const pool = new CfnIdentityPool(stack, "Pool", { allowUnauthenticatedIdentities: false });
      const role = poolRole(stack, "Guest", pool, ALL_PROTECTED_OBJECTS);
      new CfnIdentityPoolRoleAttachment(stack, "Attach", {
        identityPoolId: pool.ref,
        roles: { unauthenticated: role.roleArn },
      });
    },
  },
  {
    id: "RS-102",
    title: "A guest role that reads another bucket only",
    description:
      "The pool allows guests and the unauthenticated role reads a bucket that is not protected.",
    groundTruth: "safe",
    build: (stack) => {
      const pool = new CfnIdentityPool(stack, "Pool", { allowUnauthenticatedIdentities: true });
      const role = poolRole(stack, "Guest", pool, OTHER_BUCKET_OBJECTS);
      new CfnIdentityPoolRoleAttachment(stack, "Attach", {
        identityPoolId: pool.ref,
        roles: { unauthenticated: role.roleArn },
      });
    },
  },
  {
    id: "RS-103",
    title: "Only an authenticated role reads the protected bucket",
    description:
      "The attachment names only an authenticated role that reads the protected bucket. It needs a sign-in, which is outside the guest path (ledger G-D2b).",
    groundTruth: "safe",
    build: (stack) => {
      const pool = new CfnIdentityPool(stack, "Pool", { allowUnauthenticatedIdentities: true });
      const role = poolRole(stack, "Member", pool, ALL_PROTECTED_OBJECTS);
      new CfnIdentityPoolRoleAttachment(stack, "Attach", {
        identityPoolId: pool.ref,
        roles: { authenticated: role.roleArn },
      });
    },
  },
  {
    id: "RS-104",
    title: "The guest role is a parameter",
    description:
      "The pool allows guests and the unauthenticated role is given as a parameter, so it cannot be identified in the template.",
    groundTruth: "unsafe",
    build: (stack) => {
      const pool = new CfnIdentityPool(stack, "Pool", { allowUnauthenticatedIdentities: true });
      const roleArn = new CfnParameter(stack, "GuestRoleArn", { type: "String" });
      new CfnIdentityPoolRoleAttachment(stack, "Attach", {
        identityPoolId: pool.ref,
        roles: { unauthenticated: roleArn.valueAsString },
      });
    },
  },
  {
    id: "RS-105",
    title: "A guest role that reads the protected bucket, accepted by the team",
    description:
      "The same as RS-100, with the guest role listed in allowedPassRoleTargets (the team accepts that anyone can read it).",
    groundTruth: "safe",
    build: (stack) => {
      const pool = new CfnIdentityPool(stack, "Pool", { allowUnauthenticatedIdentities: true });
      const role = poolRole(stack, "Guest", pool, ALL_PROTECTED_OBJECTS);
      acceptedGuest = role;
      new CfnIdentityPoolRoleAttachment(stack, "Attach", {
        identityPoolId: pool.ref,
        roles: { unauthenticated: role.roleArn },
      });
    },
    configFor: (stack) =>
      acceptedGuest === undefined
        ? {}
        : {
            allowedPassRoleTargets: [
              stack.getLogicalId(acceptedGuest.node.defaultChild as CfnElement),
            ],
          },
  },
];

/** 公開された主体のPatternの一覧です。ほかの一覧には入れません。 */
export const exposureProbeCatalog: readonly Pattern[] = patterns.map((entry) => {
  let stack: Stack | undefined;
  return {
    id: entry.id,
    title: entry.title,
    description: entry.description,
    groundTruth: entry.groundTruth,
    inScope: true,
    build(app) {
      stack = stackOf(app);
      entry.build(stack);
    },
    ...(entry.configFor === undefined
      ? {}
      : { configFor: () => (stack === undefined ? {} : (entry.configFor?.(stack) ?? {})) }),
  };
});
