import { Stack, type StackProps } from "aws-cdk-lib";
import { FederatedPrincipal, type IRole, PolicyStatement, Role } from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
import { ACCOUNT } from "./config.js";

export interface PipelineProps extends StackProps {
  /** A role of another stack (cross-stack reference), or a literal ARN. */
  readonly target: IRole | string;
}

/** A separate pipeline stack, as platform teams often keep. Only created by the cross-stack variants. */
export class PipelineStack extends Stack {
  constructor(scope: Construct, id: string, props: PipelineProps) {
    super(scope, id, props);
    const role = new Role(this, "PipelineRole", {
      roleName: "shop-pipeline",
      assumedBy: new FederatedPrincipal(
        `arn:aws:iam::${ACCOUNT}:oidc-provider/token.actions.githubusercontent.com`,
        {},
        "sts:AssumeRoleWithWebIdentity",
      ),
    });
    const target = typeof props.target === "string" ? props.target : props.target.roleArn;
    role.addToPolicy(new PolicyStatement({ actions: ["iam:PassRole"], resources: [target] }));
    role.addToPolicy(new PolicyStatement({ actions: ["lambda:CreateFunction"], resources: ["*"] }));
  }
}
