/** 権限昇格経路を検出するルールの安定した識別子です。 */
export const RULE_ID = "PG-IAM-004" as const;
/**
 * IAMを書き換えて権限を得る経路（自己昇格）のルールIDです（spec proofgate-self-escalation）。
 * The rule ID of paths in which a role changes IAM itself (self-escalation).
 */
export const RULE_ID_POLICY_WRITE = "PG-IAM-005" as const;

/**
 * テンプレートの外の主体（インターネット上の誰でも）が保護バケットに届く経路のルールIDです（spec proofgate-coverage-expansion, Step 3）。
 * The rule ID of paths in which a principal outside the template (anyone on the internet) reaches a protected bucket.
 */
export const RULE_ID_EXPOSURE = "PG-IAM-006" as const;
/** CloudFormationのPolicy Statementを、出典付きで正規化した表現です。 */
export interface StatementModel {
  readonly effect: "Allow" | "Deny";
  readonly actions: readonly string[];
  readonly resources: readonly string[];
  readonly sourcePath: string;
}

/** IAMロールの信頼先と、ロールへ付与された権限をまとめた表現です。 */
export interface RoleModel {
  readonly logicalId: string;
  readonly roleName?: string;
  readonly trustServices: readonly string[];
  readonly statements: readonly StatementModel[];
}

/**
 * ロールで動く既存のリソースの種類です（spec proofgate-implicit-role-paths。EC2以降はspec proofgate-coverage-expansion）。
 * Kinds of existing resources that run as a role. The kinds after the first three come from spec proofgate-coverage-expansion.
 */
export type ResourceKind =
  | "lambda-function"
  | "codebuild-project"
  | "stepfunctions-state-machine"
  | "ec2-instance"
  | "ec2-launch-template"
  | "ecs-task"
  | "sagemaker-notebook-instance"
  | "apprunner-service"
  | "batch-job-definition"
  | "agentcore-runtime"
  | "agentcore-code-interpreter";
/**
 * ロールを持つリソースです。主体がこのリソースを変更できると、`iam:PassRole`なしでそのロールの権限でコードを動かせます。
 * A resource that runs as a role. A principal that can change it can run code as that role without `iam:PassRole`.
 */
export interface ResourceModel {
  readonly logicalId: string;
  readonly kind: ResourceKind;
  /** テンプレートがリテラルで付けた物理名です。なければ、不透明な名前`_generated_<LogicalId>`として読みます。 */
  readonly name?: string;
  /** 物理名がintrinsicで、値を読めないときtrueです。どのResourceパターンも一致しうるものとして扱います（過剰検出の側）。 */
  readonly nameUnknown?: boolean;
  /** このリソースが引き受けるロール（同じテンプレート内）のLogical IDです。 */
  readonly roleLogicalId?: string;
  /** ロールを特定できないときtrueです（パラメータ、インポート、テンプレートにないロールなど）。このとき`roleLogicalId`はありません。 */
  readonly roleUnknown?: boolean;
  readonly sourcePath: string;
}
/**
 * 公開された主体（インターネット上の誰でも）が保護バケットに届きうる設定です（spec proofgate-coverage-expansion, Step 3と4）。
 * 2種類あります。`cognito-guest-role`は、CognitoのIDプールのゲスト（認証なし）ロールです（ゲストを許可しないプールは、モデルに
 * 入れません）。`s3-bucket-policy`は、`Principal: *`のAllowを持つバケットポリシーのStatement 1つです。
 * A setting through which a public principal (anyone on the internet) may reach a protected bucket. Two kinds:
 * `cognito-guest-role` (the guest role of a Cognito identity pool; a pool that does not allow guests is not put in the model)
 * and `s3-bucket-policy` (one `Allow` statement of a bucket policy with `Principal: *`).
 */
export interface ExposureModel {
  /** `cognito-guest-role`はロールを結び付けるリソース（`AWS::Cognito::IdentityPoolRoleAttachment`）、`s3-bucket-policy`はバケットポリシーのLogical IDです。 */
  readonly logicalId: string;
  readonly kind: "cognito-guest-role" | "s3-bucket-policy";
  /** IDプールのLogical IDです（テンプレート内のプールを指すとき）。`cognito-guest-role`だけです。 */
  readonly poolLogicalId?: string;
  /** 公開されるロール（同じテンプレート内）のLogical IDです。`cognito-guest-role`だけです。 */
  readonly roleLogicalId?: string;
  /** ロールを特定できないときtrueです。このとき`roleLogicalId`はありません。`cognito-guest-role`だけです。 */
  readonly roleUnknown?: boolean;
  /**
   * `s3-bucket-policy`だけです。公開されたStatement（アクションと、バケットのResource）です。バケットポリシーのStatementは、
   * `Principal`を持つため、ロールのStatementとは別に、ここに持ちます。
   * Only for `s3-bucket-policy`: the public statement (actions and bucket Resources).
   */
  readonly statements?: readonly StatementModel[];
  /**
   * `s3-bucket-policy`だけです。Statementが`Condition`、`NotPrincipal`、読めない`Principal`を持つとき、trueです。ProofGateは
   * その条件を評価しないため、保護バケットに届くなら`PG-IAM-003`で拒否します。
   * Only for `s3-bucket-policy`: the statement has a `Condition`, a `NotPrincipal`, or a `Principal` that cannot be read.
   */
  readonly conditional?: boolean;
  readonly sourcePath: string;
}
/** TypeScriptとLeanの間で受け渡す、CDKに依存しないスタックモデルです。 */
export interface StackModel {
  readonly version: "1";
  readonly roles: readonly RoleModel[];
  /** ロールで動くリソースです。なければ空として読みます。 */
  readonly resources?: readonly ResourceModel[];
  /** 公開された主体がロールの資格情報を得られる設定です。なければ空として読みます。 */
  readonly exposures?: readonly ExposureModel[];
}

/** アプリケーションごとに指定するProofGateの安全条件です。 */
export interface ProofGateConfig {
  /** 権限昇格経路から保護するS3バケットARNです。空配列はFail Closedで拒否します。 */
  readonly protectedBucketArns: readonly string[];
  /** 明示的に許可するPassRole先のLogical IDです。 */
  readonly allowedPassRoleTargets?: readonly string[];
  /**
   * IAMを書き換えることが意図されたロールのLogical IDです。`PG-IAM-005`の対象から除きます（spec proofgate-self-escalation）。
   * Logical IDs of roles that write IAM on purpose; they are excluded from `PG-IAM-005`. An ID that matches no role is ignored.
   */
  readonly allowedPolicyWriters?: readonly string[];
}

/** PG-IAM-004で検出した経路と、診断表示に必要な根拠です。 */
export interface Violation {
  readonly ruleId: typeof RULE_ID | typeof RULE_ID_POLICY_WRITE | typeof RULE_ID_EXPOSURE;
  readonly principalLogicalId: string;
  readonly targetRoleLogicalId: string;
  readonly protectedBucketArn: string;
  readonly sourcePaths: readonly string[];
  readonly explanation: string;
  /**
   * `iam:PassRole`の要らない経路のとき、変更できるリソースのLogical IDです。PassRoleの経路にはありません。
   * Set for a path without `iam:PassRole`: the Logical ID of the resource that the principal can change.
   */
  readonly resourceLogicalId?: string;
}

/** 現在の有限モデルへ安全に変換できなかったCloudFormation構文です。 */
export interface UnsupportedFinding {
  readonly sourcePath: string;
  readonly reason: string;
}

/** 抽出結果です。未対応構文が1つでもあればmodelは返しません。 */
export interface ExtractionResult {
  readonly model?: StackModel;
  readonly unsupported: readonly UnsupportedFinding[];
}
