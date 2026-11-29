import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";
import { App, PermissionsBoundary, Validations } from "aws-cdk-lib";
import {
  ACCOUNT,
  PROTECTED_BUCKET,
  REGION,
  SCALES,
  type Scale,
  SERVICES_PER_STACK,
  VARIANTS,
  type Variant,
} from "./config.js";
import { DataStack } from "./data-stack.js";
import { PlatformStack } from "./platform-stack.js";
import { ServicesStack } from "./services-stack.js";
import { applyVariant, perServiceDeploy } from "./variants.js";

const app = new App();
const scale = String(app.node.tryGetContext("scale") ?? "S") as Scale;
const variant = String(app.node.tryGetContext("variant") ?? "baseline") as Variant;
if (!(scale in SCALES))
  throw new Error(`unknown scale ${scale}; use ${Object.keys(SCALES).join("|")}`);
if (!VARIANTS.includes(variant)) throw new Error(`unknown variant ${variant}`);

const batch = String(app.node.tryGetContext("batch") ?? "as-written") as "as-written" | "adapted";
const env = { account: ACCOUNT, region: REGION };
new DataStack(app, "ShopData", { env });
const platform = new PlatformStack(app, "ShopPlatform", {
  env,
  batch,
  permissionsBoundary:
    variant === "boundary-aspect" ? PermissionsBoundary.fromName("shop-boundary") : undefined,
});
const total = SCALES[scale];
for (let first = 1, n = 1; first <= total; first += SERVICES_PER_STACK, n++) {
  const count = Math.min(SERVICES_PER_STACK, total - first + 1);
  new ServicesStack(app, `ShopServices${n}`, {
    env,
    first,
    count,
    perService: perServiceDeploy(variant),
  });
}
applyVariant(app, platform, variant);

// Register ProofGate only when PROOFGATE=1, so plain synth is not affected.
if (process.env.PROOFGATE === "1") {
  Validations.of(app).addPlugins(
    new ProofGateValidator({ protectedBucketArns: [`arn:aws:s3:::${PROTECTED_BUCKET}`] }),
  );
}

app.synth();
