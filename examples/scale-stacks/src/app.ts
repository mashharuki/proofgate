import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";
import { App, Validations } from "aws-cdk-lib";
import { ACCOUNT, PROTECTED_BUCKET, REGION, SCALES, type Scale, VARIANTS, type Variant } from "./config.js";
import { DataStack } from "./data-stack.js";
import { PlatformStack } from "./platform-stack.js";
import { applyVariant, perServiceDeploy } from "./variants.js";

const app = new App();
const scale = String(app.node.tryGetContext("scale") ?? "S") as Scale;
const variant = String(app.node.tryGetContext("variant") ?? "baseline") as Variant;
if (!(scale in SCALES)) throw new Error(`unknown scale ${scale}; use ${Object.keys(SCALES).join("|")}`);
if (!VARIANTS.includes(variant)) throw new Error(`unknown variant ${variant}`);

const env = { account: ACCOUNT, region: REGION };
new DataStack(app, "ShopData", { env });
const platform = new PlatformStack(app, "ShopPlatform", {
  env,
  generatedServices: SCALES[scale],
  perService: perServiceDeploy(variant),
});
applyVariant(app, platform, variant);

// Register ProofGate only when PROOFGATE=1, so plain synth is not affected.
if (process.env.PROOFGATE === "1") {
  Validations.of(app).addPlugins(new ProofGateValidator({ protectedBucketArns: [`arn:aws:s3:::${PROTECTED_BUCKET}`] }));
}

app.synth();
