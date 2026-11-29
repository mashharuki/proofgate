export const ACCOUNT = "123456789012";
export const REGION = "ap-northeast-1";
export const PROTECTED_BUCKET = "customer-data";

// Number of generated microservices per scale (the fixed part of the platform is always present).
export const SCALES = { S: 1, M: 3, L: 15, XL: 32 } as const;
export type Scale = keyof typeof SCALES;

export const VARIANTS = [
  "baseline",
  "passrole-lambda",
  "passrole-ecs",
  "passrole-codebuild",
  "passrole-glue",
  "passrole-states",
  "passrole-ec2",
  "passrole-account-wildcard",
  "passrole-grant",
  "implicit-lambda-updatecode",
  "implicit-codebuild-startbuild",
  "implicit-states-update",
  "passrole-prefix-only",
  "self-putrolepolicy",
  "create-role-grant",
  "per-service-deploy",
  "safe-unreaching-target",
  "safe-scoped-resource",
  "safe-wrong-service",
  "oos-passedtoservice-condition",
  "oos-condition-safe",
  "oos-cross-stack-ref",
  "oos-cross-stack-literal",
  "oos-assume-role-chain",
  "oos-managed-admin",
  "oos-managed-readonly",
  "boundary-aspect",
] as const;
export type Variant = (typeof VARIANTS)[number];

// A stack holds at most 500 resources; about 23 per service, so services go to extra stacks of this size.
export const SERVICES_PER_STACK = 15;
