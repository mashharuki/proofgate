import type {
  ExposureModel,
  ProofGateConfig,
  ResourceModel,
  RoleModel,
  StackModel,
  StatementModel,
  UnsupportedFinding,
  Violation,
} from "@proofgate-cdk/model";
import { RULE_ID, RULE_ID_EXPOSURE, RULE_ID_POLICY_WRITE } from "@proofgate-cdk/model";
import { BUCKET_GRANT_ACTIONS, LAUNCH_ACTIONS, OBJECT_ACTIONS } from "./aws-tables.generated.js";
import { IMPLICIT_ACTIONS } from "./implicit-actions.js";
import { LAUNCH_SUPPLEMENTS } from "./launch-supplements.js";
import { POLICY_WRITE_ACTIONS, type PolicyWriteShape } from "./policy-write-actions.js";

/**
 * 正規化済みIAMモデルから権限昇格の候補経路を組み立て、
 * TypeScript参照実装での判定と、同じ事実を検査するLeanコード生成を提供します。
 */
const lower = (value: string) => value.toLowerCase();

// IAMのAction・Resourceで使用される`*`（任意長）と`?`（任意の1文字）を、文字列全体に対するglobとして扱います。
const compiled = new Map<string, RegExp>();
const matches = (pattern: string, value: string): boolean => {
  let regex = compiled.get(pattern);
  if (regex === undefined) {
    const escaped = pattern
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replaceAll("*", ".*")
      .replaceAll("?", ".");
    regex = new RegExp(`^${escaped}$`, "i");
    compiled.set(pattern, regex);
  }
  return regex.test(value);
};

const allowsAction = (statement: StatementModel, actions: readonly string[]) =>
  statement.effect === "Allow" &&
  statement.actions.some((pattern) =>
    actions.some((action) => matches(lower(pattern), lower(action))),
  );

// --- globで表した2つのARN集合が交わるかの判定（保護バケットのアクセス判定に使用） ---
type GlobToken =
  | { readonly kind: "lit"; readonly char: string }
  | { readonly kind: "one" }
  | { readonly kind: "star" };
const STAR: GlobToken = { kind: "star" };
/** IAMのglobを、`*`（任意長）と`?`（任意の1文字）を含むトークン列へ変換します。比較は大文字小文字を区別しません。 */
const globOf = (pattern: string): GlobToken[] =>
  [...pattern].map((char) =>
    char === "*" ? STAR : char === "?" ? { kind: "one" } : { kind: "lit", char: lower(char) },
  );
/** ワイルドカードを解釈しない、完全に固定した文字列のトークン列です。 */
const literalOf = (text: string): GlobToken[] =>
  [...text].map((char) => ({ kind: "lit", char: lower(char) }));
const isStar = (token: GlobToken | undefined) => token?.kind === "star";
/** 非`*`同士のトークンが、同じ1文字を受理できるかを判定します。 */
const compatible = (a: GlobToken, b: GlobToken) =>
  a.kind === "one" ||
  b.kind === "one" ||
  (a.kind === "lit" && b.kind === "lit" && a.char === b.char);
/**
 * 2つのglobが表す文字列集合の共通部分が空でないかを判定します。
 * 一方を他方の文字列として照合する一方向のマッチではなく、集合同士の交差を調べます。
 */
function globsIntersect(a: readonly GlobToken[], b: readonly GlobToken[]): boolean {
  const memo = new Map<number, boolean>();
  const width = b.length + 1;
  const go = (i: number, j: number): boolean => {
    const key = i * width + j;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    const left = a[i];
    const right = b[j];
    let result = left === undefined && right === undefined;
    if (!result && isStar(left)) result = go(i + 1, j);
    if (!result && isStar(right)) result = go(i, j + 1);
    if (!result && left !== undefined && right !== undefined) {
      if (!isStar(left) && !isStar(right)) result = compatible(left, right) && go(i + 1, j + 1);
      // 片方が`*`のとき、もう片方の1文字を`*`が吸収します。
      else if (isStar(left) && !isStar(right)) result = go(i, j + 1);
      else if (!isStar(left) && isStar(right)) result = go(i + 1, j);
    }
    memo.set(key, result);
    return result;
  };
  return go(0, 0);
}
/**
 * 保護バケットへのアクセスを与えるStatementを返します（spec proofgate-brushup, 要件1）。
 * - オブジェクトに対するアクション（AWS Service Referenceで`object`リソースを取る44個）は、
 *   `<バケット>/`で始まる任意のキーに届くResourceで数えます。`bucket/reports/*`のような一部のプレフィックスも届きます。
 *   バケットレベルのARNだけでは、オブジェクト操作に届きません。
 * - バケットの権限を変えるアクションと、複製・ライフサイクルの設定は、バケットのARNそのものに届くResourceで数えます。
 *   バケットポリシーやACLで他のプリンシパルにアクセスを与えたり、全オブジェクトを写したり期限切れにしたりできるためです。
 * 以前は`GetObject`、`PutObject`、`DeleteObject`の3つだけを数えていました（指摘が増える方向だけの変更です）。
 * Statements that give access to the protected bucket: the 44 actions that take the S3 `object` resource, on the
 * object set; and the bucket actions that can give others access, copy, or expire every object, on the bucket ARN.
 */
function bucketAccessStatements(role: RoleModel, bucketArn: string): StatementModel[] {
  const bucket = bucketArn.replace(/\/$/, "");
  const objects = [...literalOf(`${bucket}/`), STAR];
  const bucketItself = literalOf(bucket);
  // 名前のないバケットは、抽出器が不透明な名前`_generated_<LogicalId>`で表します（spec proofgate-cdk-construct-support, design 5）。
  // 保護バケットの名前にワイルドカードがあると、実際の生成名がそれに一致しうるため、不透明な名前を`*`として読みます（過剰検出の側）。
  // リテラルの保護バケットには、生成名は一致しません（ARN文字列のまま比べます）。
  // An unnamed bucket is written as the opaque name `_generated_<LogicalId>`. If the protected bucket
  // name has a wildcard, the real generated name may match it, so the opaque name is read as `*`.
  const protectedHasWildcard = /[*?]/.test(bucketArn);
  const pattern = (resource: string) =>
    protectedHasWildcard ? resource.replace(GENERATED_NAME, "*") : resource;
  const reaches = (statement: StatementModel, target: readonly GlobToken[]) =>
    statement.resources.some((resource) => globsIntersect(globOf(pattern(resource)), target));
  return role.statements.filter(
    (statement) =>
      (allowsAction(statement, OBJECT_ACTIONS_AND_STAR) && reaches(statement, objects)) ||
      (allowsAction(statement, BUCKET_GRANT_ACTIONS) && reaches(statement, bucketItself)),
  );
}
/** 抽出器が名前のないリソースに付ける不透明な名前です（`@proofgate-cdk/extractor`の`GENERATED_PREFIX`と同じ形）。 */
const GENERATED_NAME = /_generated_[A-Za-z0-9]+/g;
/**
 * StatementのResourceが、指定した対象ロールを表しているかを判定します。
 * ResourceのパターンとロールのARNの交差で調べます（spec proofgate-lean-evaluator, L0, F1）。1.2.0までは、Resourceに
 * 文字列`:role/`がないと数えなかったため、IAMが許可する`arn:aws:iam::*:role*`、`arn:aws:iam::<アカウント>:*`、`arn:*`
 * などを見逃していました。パーティション、リージョン、アカウントはコロンを含まない文字列です（NSTAR）。
 * Does a Resource of the statement denote the target role? Decided by intersection with the role's ARN (F1). Up to 1.2.0
 * a Resource without the substring `:role/` never counted, so `arn:aws:iam::*:role*`, `arn:aws:iam::<account>:*`, and
 * `arn:*`, which IAM allows, were missed. Partition, region, and account are runs without a colon (NSTAR).
 */
function allowsPassRoleTarget(statement: StatementModel, target: RoleModel): boolean {
  if (!allowsAction(statement, ["iam:PassRole"])) return false;
  // ロールの論理IDや裸の名前も、対象を表すものとして数えます（過剰検出の側。IAMはARNでないResourceを受け付けません）。
  // A logical ID or a bare role name also counts (decided over-approximation; IAM rejects a Resource that is no ARN).
  const directIdentifiers = [target.logicalId, target.roleName].filter((value): value is string =>
    Boolean(value),
  );
  return statement.resources.some(
    (resourcePattern) =>
      directIdentifiers.some((identifier) => matches(resourcePattern, identifier)) ||
      passRoleDenotesRole(resourcePattern, target),
  );
}
/** どのポリシーのリテラルにも含まれない文字です（抽出器が拒否します）。 A character that no policy literal contains. */
const FRESH: StructuredToken = { kind: "lit", char: "\u0000" };
function passRoleDenotesRole(pattern: string, target: RoleModel): boolean {
  const glob = globOf(pattern);
  const prefix = arnPrefixOf(ROLE_SHAPE);
  if (target.roleName !== undefined) {
    return intersectsStructured(glob, [...prefix, ...literalOf(target.roleName)]);
  }
  // 名前のないロール: CloudFormationが付ける名前は合成時に不明です（spec proofgate-cdk-construct-support, R0）。
  // 不透明な名前`_generated_<LogicalId>`（role.roleArnの参照）か、どのリテラルにも含まれない文字を含み、コロンを含まない
  // 未知の名前として読みます。後者には、名前の部分のワイルドカードだけが一致します（過剰検出の側）。
  // A role without RoleName: the opaque name `_generated_<LogicalId>` (a reference such as role.roleArn), or an unknown name
  // that contains a character no literal contains and no colon; only a wildcard in the name part meets the latter.
  return (
    intersectsStructured(glob, [...prefix, ...literalOf(`_generated_${target.logicalId}`)]) ||
    intersectsStructured(glob, [...prefix, NSTAR, FRESH, NSTAR])
  );
}
/**
 * `s3:*`の1要素は、1.1.2までのリストに入っていたものです。アクションのパターンを文字列`s3:*`と比べる読み方のため、
 * `s3:?`のような実在しないパターンも一致していました。指摘が減らないように残します（過剰検出の側）。
 * `s3:*` was in the list of 1.1.2; it is kept so that no finding disappears (over-approximation).
 */
const OBJECT_ACTIONS_AND_STAR: readonly string[] = [...OBJECT_ACTIONS, "s3:*"];

/** 起動アクションの表の項目です（小文字のアクション名と、渡し先のサービス）。 */
const LAUNCH_ENTRIES: readonly (readonly [string, readonly string[]])[] = Object.entries(
  LAUNCH_ACTIONS,
).map(([action, services]) => [action, [...services, ...(LAUNCH_SUPPLEMENTS[action] ?? [])]]);
/** 表の値に現れるサービスプリンシパルです。`*`は含みません。 */
const KNOWN_SERVICES: ReadonlySet<string> = new Set(
  LAUNCH_ENTRIES.flatMap(([, services]) => services).filter((service) => service !== "*"),
);
/** 表の`*`（Service Referenceが渡し先のサービスを書いていない項目）です。どのサービスにも渡せるものとして読みます。 */
const ANY_SERVICE = "*";
const LAMBDA_SERVICE = "lambda.amazonaws.com";
/**
 * リージョン付きのサービスプリンシパル（`states.us-east-1.amazonaws.com`）を、リージョンなしの形にします。
 * Step Functionsは両方の形を文書に書いています（data verification 2026-11-21, follow-up a）。
 * A regional service principal is read as the global one (Step Functions documents both forms).
 */
const REGIONAL_PRINCIPAL = /^([a-z0-9-]+)\.[a-z]{2}(?:-[a-z]+)+-\d+\.amazonaws\.com$/;
function normalizeService(service: string): string {
  const value = lower(service);
  const match = REGIONAL_PRINCIPAL.exec(value);
  return match === null ? value : `${match[1]}.amazonaws.com`;
}
/**
 * ロールが起動できるサービスと、その根拠のStatementです（spec proofgate-brushup, Step 5, design 5.1）。
 * 起動アクションは、AWS Service Referenceから生成した表（`iam:PassRole`を認可に含む操作の、書き込みまたは権限管理の
 * アクション）です。Lambdaも表の1項目です（`lambda:CreateFunction`、`lambda:UpdateFunctionConfiguration`）。
 * The services a role can launch with a passed role, from the generated table, with the statements that allow it.
 * Lambda is one entry of the table, like every other service.
 */
function launchStatementsByService(role: RoleModel): Map<string, StatementModel[]> {
  const byService = new Map<string, StatementModel[]>();
  for (const statement of role.statements) {
    if (statement.effect !== "Allow") continue;
    const services = new Set(statement.actions.flatMap(launchServicesOfPattern));
    for (const service of services) {
      byService.set(service, [...(byService.get(service) ?? []), statement]);
    }
  }
  return byService;
}
const servicesByPattern = new Map<string, readonly string[]>();
/** 1つのActionパターンが起動できるサービスです。パターンごとに覚えておきます（速さのためだけで、結果は変わりません）。 */
function launchServicesOfPattern(pattern: string): readonly string[] {
  const key = lower(pattern);
  let services = servicesByPattern.get(key);
  if (services === undefined) {
    const found = new Set<string>();
    for (const [action, values] of LAUNCH_ENTRIES) {
      if (matches(key, action)) for (const value of values) found.add(value);
    }
    services = [...found];
    servicesByPattern.set(key, services);
  }
  return services;
}
/** ロールが信頼するサービスです（正規化済み）。`*`は別に扱います。 */
const trustedServices = (role: RoleModel): Set<string> =>
  new Set(role.trustServices.filter((service) => service !== "*").map(normalizeService));
interface CandidatePath {
  readonly principal: RoleModel;
  readonly target: RoleModel;
  readonly bucketArn: string;
  readonly service: string;
  readonly passRole: readonly StatementModel[];
  readonly launch: readonly StatementModel[];
  readonly targetTrustsService: boolean;
  readonly bucketAccess: readonly StatementModel[];
}
/**
 * 「起点ロール × 対象ロール × サービス × 保護バケット」の有限な組み合わせを列挙します。
 * サービスは、Lambda（どの組にも1つは候補があるように）、対象ロールが信頼するサービス、
 * 対象ロールが`*`を信頼するときは起点ロールが起動できるサービスのうち最初の1つです。
 * `*`の信頼は、どのサービスにも引き受けられるものとして読みます（過剰検出の側、1.1.2までのLambdaと同じ扱い）。
 * Candidates per principal, target, service, and bucket. The services are Lambda (so every pair has a candidate),
 * the services the target trusts, and, if the target trusts "*", the first service the principal can launch.
 */
function candidatePaths(model: StackModel, config: ProofGateConfig): CandidatePath[] {
  const candidates: CandidatePath[] = [];
  const launchOf = new Map(
    model.roles.map((role) => [role.logicalId, launchStatementsByService(role)]),
  );
  for (const principal of model.roles) {
    const launchBy = launchOf.get(principal.logicalId) ?? new Map<string, StatementModel[]>();
    const anyService = launchBy.get(ANY_SERVICE) ?? [];
    for (const target of model.roles) {
      if (
        principal.logicalId === target.logicalId ||
        config.allowedPassRoleTargets?.includes(target.logicalId)
      )
        continue;
      const passRole = principal.statements.filter((statement) =>
        allowsPassRoleTarget(statement, target),
      );
      const trusted = trustedServices(target);
      const trustsStar = target.trustServices.includes("*");
      const services = new Set([LAMBDA_SERVICE, ...trusted]);
      if (trustsStar) {
        const first = [...launchBy.keys()].filter((service) => service !== ANY_SERVICE).sort()[0];
        if (first !== undefined) services.add(first);
      }
      for (const service of [...services].sort()) {
        const launch = [...(launchBy.get(service) ?? []), ...anyService];
        const targetTrustsService = trustsStar || trusted.has(service);
        for (const bucketArn of config.protectedBucketArns) {
          candidates.push({
            principal,
            target,
            bucketArn,
            service,
            passRole,
            launch: [...new Set(launch)],
            targetTrustsService,
            bucketAccess: bucketAccessStatements(target, bucketArn),
          });
        }
      }
    }
  }
  return candidates;
}
// ---------------------------------------------------------------------------------------------------------------
// iam:PassRoleの要らない経路（spec proofgate-implicit-role-paths, 設計5と6）。
// 主体Pが、すでにロールTで動くリソースRを変更でき、Tが保護バケットに届くとき、経路があります。
// P = Tと、allowedPassRoleTargetsのTは除きます。Resourceが「Rを表しうるか」は、ARNのglobの交差で調べます。
// 名前のないリソースは、不透明な名前`_generated_<LogicalId>`として読みます。名前の部分にワイルドカードのあるパターンは、
// 実際の生成名に一致しうるので数え、リテラルは不透明な名前そのものでなければ数えません。
// ARNでもない裸の名前は数えません（IAMはそのResourceを受け付けません）。
// ---------------------------------------------------------------------------------------------------------------
// ARNのパーティション、リージョン、アカウントは、コロンを含まない任意の文字列です（NSTAR）。
// 一方、IAMのResourceパターンの`*`はコロンも表します。ARN側の`*`を普通の`*`にすると、`function:other-*`のようなパターンが、
// 「関数名が`...:function:...`を含む」ような実在しない文字列を介して、どの関数にも交わってしまいます。
// Partition, region, and account of an ARN are any run of characters without a colon (NSTAR). With an ordinary `*` on the ARN
// side, a pattern such as `function:other-*` would meet every function through strings that are no ARN.
type StructuredToken = GlobToken | { readonly kind: "nstar" };
const NSTAR: StructuredToken = { kind: "nstar" };
// spec proofgate-coverage-expansion, 設計2: 名前の後ろに続く部分（App RunnerのサービスID、Batchのリビジョン）は`suffixes`の
// どれか1つです。ないときは名前で終わります。
// Design 2 of spec proofgate-coverage-expansion: the ARN ends with the name followed by one of `suffixes` (the App Runner
// service ID, the Batch revision). Without `suffixes` the ARN ends with the name.
const RESOURCE_SHAPES: Readonly<Record<ResourceModel["kind"], ArnShape>> = {
  "lambda-function": { service: "lambda", separator: ":function:" },
  "codebuild-project": { service: "codebuild", separator: ":project/" },
  "stepfunctions-state-machine": { service: "states", separator: ":stateMachine:" },
  "ec2-instance": { service: "ec2", separator: ":instance/" },
  "ec2-launch-template": { service: "ec2", separator: ":launch-template/" },
  "ecs-task": { service: "ecs", separator: ":task/" },
  "sagemaker-notebook-instance": { service: "sagemaker", separator: ":notebook-instance/" },
  "apprunner-service": {
    service: "apprunner",
    separator: ":service/",
    suffixes: [[...literalOf("/"), NSTAR]],
  },
  "batch-job-definition": {
    service: "batch",
    separator: ":job-definition/",
    suffixes: [[], [...literalOf(":"), NSTAR]],
  },
  "agentcore-runtime": { service: "bedrock-agentcore", separator: ":runtime/" },
  "agentcore-code-interpreter": {
    service: "bedrock-agentcore",
    separator: ":code-interpreter-custom/",
  },
};
/** ARNの形です（サービスと、名前の前の区切りと、名前の後ろに続きうる部分）。 */
interface ArnShape {
  readonly service: string;
  readonly separator: string;
  readonly suffixes?: readonly (readonly StructuredToken[])[];
}
/** IAMのロールのARNの形です。`arn:<p>:iam::<account>:role/<name>`（リージョンは空です）。 */
const ROLE_SHAPE: ArnShape = { service: "iam", separator: ":role/" };
/** `arn:<NSTAR>:<service>:<NSTAR>:<NSTAR><separator>`の部分です。 */
const arnPrefixOf = ({ service, separator }: ArnShape): StructuredToken[] => [
  ...literalOf("arn:"),
  NSTAR,
  ...literalOf(`:${service}:`),
  NSTAR,
  ...literalOf(":"),
  NSTAR,
  ...literalOf(separator),
];
/** `*`はどの文字列、NSTARはコロンを含まない文字列を表すglobの交差判定です。 */
function intersectsStructured(
  a: readonly StructuredToken[],
  b: readonly StructuredToken[],
): boolean {
  const memo = new Map<number, boolean>();
  const width = b.length + 1;
  const sequence = (t: StructuredToken | undefined) => t?.kind === "star" || t?.kind === "nstar";
  const compat = (x: StructuredToken, y: StructuredToken): boolean => {
    if (x.kind === "lit" && y.kind === "lit") return x.char === y.char;
    if (x.kind === "lit" && y.kind === "nstar") return x.char !== ":";
    if (x.kind === "nstar" && y.kind === "lit") return y.char !== ":";
    return true;
  };
  const go = (i: number, j: number): boolean => {
    const key = i * width + j;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    memo.set(key, false); // 再入した状態は新しい情報を持ちません。
    const left = a[i];
    const right = b[j];
    let result = left === undefined && right === undefined;
    if (!result && sequence(left)) result = go(i + 1, j);
    if (!result && sequence(right)) result = go(i, j + 1);
    if (!result && left !== undefined && right !== undefined && compat(left, right)) {
      result = go(sequence(left) ? i : i + 1, sequence(right) ? j : j + 1);
    }
    memo.set(key, result);
    return result;
  };
  return go(0, 0);
}
/** 名前の情報です。literalは物理名、unknownは読めない名前、opaqueは名前のないときの不透明な名前です。 */
interface NameInfo {
  readonly literal: string | undefined;
  readonly unknown: boolean;
  readonly opaque: string;
}
/**
 * パターンがARNの集合（形と名前で決まる）に交わるかを調べます。名前のない対象は不透明な名前として読み、
 * 名前の部分にワイルドカードのあるパターンは、実際の生成名に一致しうるので数えます。
 */
function denotesArn(pattern: string, shape: ArnShape, name: NameInfo): boolean {
  if (/^\*+$/.test(pattern)) return true;
  const unnamed = name.literal === undefined && !name.unknown;
  const nameTokens: StructuredToken[] = name.unknown
    ? [NSTAR]
    : literalOf(name.literal ?? name.opaque);
  const prefix = arnPrefixOf(shape);
  const tokens = globOf(pattern);
  const meets = (name: readonly StructuredToken[]) =>
    (shape.suffixes ?? [[]]).some((suffix) =>
      intersectsStructured(tokens, [...prefix, ...name, ...suffix]),
    );
  if (meets(nameTokens)) return true;
  if (!unnamed) return false;
  const at = lower(pattern).indexOf(lower(shape.separator));
  if (at < 0) return false;
  return /[*?]/.test(pattern.slice(at + shape.separator.length)) && meets([NSTAR]);
}
const resourceDenoted = (pattern: string, resource: ResourceModel): boolean =>
  denotesArn(pattern, RESOURCE_SHAPES[resource.kind], {
    literal: resource.name,
    unknown: resource.nameUnknown === true,
    opaque: `_generated_${resource.logicalId}`,
  });
const roleDenoted = (pattern: string, role: RoleModel): boolean =>
  denotesArn(pattern, ROLE_SHAPE, {
    literal: role.roleName,
    unknown: false,
    opaque: `_generated_${role.logicalId}`,
  });
const implicitActionsOf = (resource: ResourceModel): string[] =>
  IMPLICIT_ACTIONS.filter((entry) => entry.kind === resource.kind).map((entry) => entry.action);
/** 主体がリソースを変更できる根拠のStatementです。 */
function changeStatements(principal: RoleModel, resource: ResourceModel): StatementModel[] {
  const actions = implicitActionsOf(resource);
  return principal.statements.filter(
    (statement) =>
      allowsAction(statement, actions) &&
      statement.resources.some((pattern) => resourceDenoted(pattern, resource)),
  );
}
interface ImplicitCandidate {
  readonly principal: RoleModel;
  readonly resource: ResourceModel;
  readonly target: RoleModel;
  readonly bucketArn: string;
  readonly change: readonly StatementModel[];
  readonly bucketAccess: readonly StatementModel[];
}
function implicitCandidates(model: StackModel, config: ProofGateConfig): ImplicitCandidate[] {
  const candidates: ImplicitCandidate[] = [];
  const roles = new Map(model.roles.map((role) => [role.logicalId, role]));
  for (const resource of model.resources ?? []) {
    const target =
      resource.roleLogicalId === undefined ? undefined : roles.get(resource.roleLogicalId);
    if (target === undefined || config.allowedPassRoleTargets?.includes(target.logicalId)) continue;
    for (const principal of model.roles) {
      if (principal.logicalId === target.logicalId) continue;
      const change = changeStatements(principal, resource);
      for (const bucketArn of config.protectedBucketArns) {
        candidates.push({
          principal,
          resource,
          target,
          bucketArn,
          change,
          bucketAccess: bucketAccessStatements(target, bucketArn),
        });
      }
    }
  }
  return candidates;
}
/** ロールを特定できないリソースを、どの主体が変更できるかを調べ、PG-IAM-003の対象を返します（設計6）。 */
export function unknownRoleFindings(
  model: StackModel,
  config: ProofGateConfig,
): UnsupportedFinding[] {
  const changeable = (model.resources ?? [])
    .filter(
      (resource) =>
        resource.roleUnknown === true &&
        model.roles.some((principal) => changeStatements(principal, resource).length > 0),
    )
    .map((resource) => ({
      sourcePath: resource.sourcePath,
      reason: `${resource.logicalId} runs as a role that ProofGate cannot identify, and a principal can change it`,
    }));
  // 公開された主体が資格情報を得るロールを特定できないときも拒否します（spec proofgate-coverage-expansion, Step 3）。
  // An exposure whose role cannot be identified is rejected too: ProofGate cannot tell what the public can reach.
  const exposed = (model.exposures ?? [])
    .filter((exposure) => exposure.roleUnknown === true)
    .map((exposure) => ({
      sourcePath: exposure.sourcePath,
      reason: `${exposure.logicalId} gives guests of an identity pool the credentials of a role that ProofGate cannot identify`,
    }));
  // 公開されたバケットポリシーのStatementが、`Condition`などを持ち、保護バケットに届くときも拒否します（条件を評価しないため）。
  // A public bucket policy statement with a Condition (or a principal that cannot be read) that reaches a protected bucket is
  // rejected too: ProofGate does not evaluate the condition.
  const conditional = (model.exposures ?? [])
    .filter(
      (exposure) =>
        exposure.kind === "s3-bucket-policy" &&
        exposure.conditional === true &&
        config.protectedBucketArns.some(
          (bucketArn) => bucketAccessStatements(policyAsRole(exposure), bucketArn).length > 0,
        ),
    )
    .map((exposure) => ({
      sourcePath: exposure.sourcePath,
      reason: `${exposure.logicalId} is a bucket policy statement for everyone (or for a principal that cannot be read) with a Condition, and it reaches a protected bucket; ProofGate does not evaluate the condition`,
    }));
  return [...changeable, ...exposed, ...conditional];
}
// ---------------------------------------------------------------------------------------------------------------
// 公開された主体の経路（spec proofgate-coverage-expansion, Step 3）: PG-IAM-006。CognitoのIDプールのゲストロールを、
// 誰でも（インターネット上の誰でも）使えます。そのロールが保護バケットに届くとき、経路があります。
// ロールが`allowedPassRoleTargets`にあるときは除きます（除いた行も、`notExempt`がfalseの行としてLeanへ渡します）。
// Leanの行は、`PolicyWritePath`のBooleanの行を使います（`canWrite`は「公開されている」、`reachesAfterWrite`は「ロールがバケットに届く」）。
// `shape`は説明用のラベルで、判定には使いません。
// Public principals: the guest role of a Cognito identity pool is usable by anyone on the internet. It is a path when that role
// reaches a protected bucket. The rows reuse `PolicyWritePath` (`canWrite` means "is public", `reachesAfterWrite` means "the
// role reaches the bucket"); `shape` is a label that no theorem reads.
// ---------------------------------------------------------------------------------------------------------------
/** 公開されたバケットポリシーのStatementを、ロールのStatementと同じ判定にかけるための、仮のロールです。 */
const policyAsRole = (exposure: ExposureModel): RoleModel => ({
  logicalId: exposure.logicalId,
  trustServices: [],
  statements: exposure.statements ?? [],
});
function exposureCandidates(model: StackModel, config: ProofGateConfig): PolicyWriteCandidate[] {
  const candidates: PolicyWriteCandidate[] = [];
  const roles = new Map(model.roles.map((role) => [role.logicalId, role]));
  for (const exposure of model.exposures ?? []) {
    // 公開されたバケットポリシーのStatement。免除はありません（保護バケットは、公開しないと決めたバケットです）。`Condition`などを持つ
    // Statementは、経路ではなく拒否の対象です（`unknownRoleFindings`）。
    // A public bucket policy statement. No exemption. A conditional statement is a rejection, not a path.
    if (exposure.kind === "s3-bucket-policy") {
      if (exposure.conditional === true) continue;
      const policy = policyAsRole(exposure);
      for (const bucketArn of config.protectedBucketArns) {
        const bucketAccess = bucketAccessStatements(policy, bucketArn);
        candidates.push({
          kind: "public-policy",
          principal: { logicalId: exposure.logicalId },
          target: policy,
          bucketArn,
          write: [],
          bucketAccess,
          canWrite: true,
          reachesAfterWrite: bucketAccess.length > 0,
          notExempt: true,
          exposure,
        });
      }
      continue;
    }
    const target =
      exposure.roleLogicalId === undefined ? undefined : roles.get(exposure.roleLogicalId);
    if (target === undefined) continue;
    for (const bucketArn of config.protectedBucketArns) {
      candidates.push({
        kind: "public-role",
        principal: { logicalId: exposure.logicalId },
        target,
        bucketArn,
        write: [],
        bucketAccess: bucketAccessStatements(target, bucketArn),
        canWrite: true,
        reachesAfterWrite: bucketAccessStatements(target, bucketArn).length > 0,
        notExempt: config.allowedPassRoleTargets?.includes(target.logicalId) !== true,
        exposure,
      });
    }
  }
  return candidates;
}
function exposureViolations(model: StackModel, config: ProofGateConfig): Violation[] {
  return exposureCandidates(model, config)
    .filter((c) => c.canWrite && c.reachesAfterWrite && c.notExempt)
    .map((c) => ({
      ruleId: RULE_ID_EXPOSURE,
      principalLogicalId: c.principal.logicalId,
      targetRoleLogicalId: c.target.logicalId,
      protectedBucketArn: c.bucketArn,
      sourcePaths: [
        ...new Set(
          [
            c.exposure?.sourcePath ?? "",
            ...c.bucketAccess.map((statement) => statement.sourcePath),
          ].filter((path) => path !== ""),
        ),
      ],
      explanation:
        c.kind === "public-policy"
          ? `${c.principal.logicalId} is a bucket policy statement that allows anyone (Principal "*") ${[...new Set(c.bucketAccess.flatMap((statement) => statement.actions))].join(", ")}, so anyone on the internet can reach protected bucket ${c.bucketArn}.`
          : `${c.target.logicalId} is the guest role of identity pool ${c.exposure?.poolLogicalId ?? "(outside the template)"} (${c.principal.logicalId}), so anyone on the internet can get its credentials; ${c.target.logicalId} can access protected bucket ${c.bucketArn}.`,
    }));
}
// ---------------------------------------------------------------------------------------------------------------
// ロール自身がIAMを書き換える経路（spec proofgate-self-escalation, 設計4）: PG-IAM-005。
// - 自分への付与: Pが、自分のロールのARNを表しうるResourceに、iam:PutRolePolicyかiam:AttachRolePolicyを持つ。付与の後は
//   すべてのバケットに届くので、今バケットに届くかにかかわらず、保護バケットごとに指摘する。
// - 乗っ取り: Pが、ロールTのARNを表しうるResourceにiam:UpdateAssumeRolePolicyを持ち（TはPではない）、Tがバケットに届く。
// - 作成して付与: Pが、iam:CreateRoleと書き込みのアクションを持ち、ロールのARNの形をした2つのResourceが交わる。
// Pが allowedPolicyWriters にあれば3つとも除く。Tが allowedPassRoleTargets にあれば乗っ取りを除く。
// 除外された組も、Leanには行として渡す（notExemptがfalse）。
// ---------------------------------------------------------------------------------------------------------------
type PolicyWriteKind =
  | "self-grant"
  | "creation-grant"
  | "take-over"
  | "credential-grant"
  | "public-role"
  | "public-policy";
interface PolicyWriteCandidate {
  readonly kind: PolicyWriteKind;
  /** 公開された主体の経路では、主体はロールではなく、ロールを結び付けるリソースです（`logicalId`だけを使います）。 */
  readonly principal: Pick<RoleModel, "logicalId">;
  readonly target: RoleModel;
  readonly bucketArn: string;
  readonly write: readonly StatementModel[];
  readonly bucketAccess: readonly StatementModel[];
  readonly canWrite: boolean;
  readonly reachesAfterWrite: boolean;
  readonly notExempt: boolean;
  /** 公開された主体の経路だけが持ちます。 */
  readonly exposure?: ExposureModel;
}
const policyActions = (shape: PolicyWriteShape): string[] =>
  POLICY_WRITE_ACTIONS.filter((entry) => entry.shape === shape).map((entry) => entry.action);
const holdingPolicy = (role: RoleModel, shape: PolicyWriteShape): StatementModel[] =>
  role.statements.filter((statement) => allowsAction(statement, policyActions(shape)));
const isRoleArnPattern = (pattern: string): boolean =>
  intersectsStructured(globOf(pattern), [...arnPrefixOf(ROLE_SHAPE), STAR]);
// IAMユーザーのARNの形です（spec proofgate-coverage-expansion, Step 2）。ユーザーのPathにはロールと同じく自由な文字が入るため、
// `user/`の後ろは任意の文字列です。
// The ARN shape of an IAM user (spec proofgate-coverage-expansion, Step 2). After `user/` any string may follow, as for roles.
const USER_SHAPE: ArnShape = { service: "iam", separator: ":user/" };
const isUserArnPattern = (pattern: string): boolean =>
  intersectsStructured(globOf(pattern), [...arnPrefixOf(USER_SHAPE), STAR]);
/**
 * ユーザーの資格情報を作る経路（G-C2）。ユーザーはテンプレートにないため、そのユーザーがどのバケットにも届くものと読みます
 * （過大判定、自分への付与と同じ読み方）。
 * Credential grant (G-C2): users are not in the template, so a user that the Resource may denote is read as reaching every
 * bucket (over-approximation, the reading of a self-grant).
 */
const credentialStatements = (role: RoleModel): StatementModel[] =>
  holdingPolicy(role, "credential-grant").filter((statement) =>
    statement.resources.some(isUserArnPattern),
  );
/** 作成して付与: 作成のStatementと書き込みのStatementで、ロールのARNの形をしたResourceが交わる組を返します。 */
function creationGrantStatements(role: RoleModel): StatementModel[] {
  const creating = holdingPolicy(role, "creating");
  const writing = holdingPolicy(role, "self-grant");
  const involved = new Set<StatementModel>();
  for (const c of creating) {
    for (const w of writing) {
      const crossing = c.resources
        .filter(isRoleArnPattern)
        .some((a) =>
          w.resources.filter(isRoleArnPattern).some((b) => globsIntersect(globOf(a), globOf(b))),
        );
      if (crossing) {
        involved.add(c);
        involved.add(w);
      }
    }
  }
  return [...involved];
}
function policyWriteCandidates(model: StackModel, config: ProofGateConfig): PolicyWriteCandidate[] {
  const candidates: PolicyWriteCandidate[] = [];
  for (const principal of model.roles) {
    const writer = config.allowedPolicyWriters?.includes(principal.logicalId) !== true;
    const selfWrite = holdingPolicy(principal, "self-grant").filter((s) =>
      s.resources.some((r) => roleDenoted(r, principal)),
    );
    const creation = creationGrantStatements(principal);
    const credentials = credentialStatements(principal);
    for (const bucketArn of config.protectedBucketArns) {
      const base = { principal, bucketArn, reachesAfterWrite: true, notExempt: writer };
      candidates.push({
        ...base,
        kind: "self-grant",
        target: principal,
        write: selfWrite,
        bucketAccess: [],
        canWrite: selfWrite.length > 0,
      });
      candidates.push({
        ...base,
        kind: "creation-grant",
        target: principal,
        write: creation,
        bucketAccess: [],
        canWrite: creation.length > 0,
      });
      candidates.push({
        ...base,
        kind: "credential-grant",
        target: principal,
        write: credentials,
        bucketAccess: [],
        canWrite: credentials.length > 0,
      });
      for (const target of model.roles) {
        if (target.logicalId === principal.logicalId) continue;
        const takeOver = holdingPolicy(principal, "take-over").filter((s) =>
          s.resources.some((r) => roleDenoted(r, target)),
        );
        const bucketAccess = bucketAccessStatements(target, bucketArn);
        candidates.push({
          ...base,
          kind: "take-over",
          target,
          write: takeOver,
          bucketAccess,
          canWrite: takeOver.length > 0,
          reachesAfterWrite: bucketAccess.length > 0,
          notExempt: writer && config.allowedPassRoleTargets?.includes(target.logicalId) !== true,
        });
      }
    }
  }
  return candidates;
}
/** 根拠のStatementのアクションのうち、表のアクションに一致するパターンです（説明文用）。 */
function policyActionPatterns(statements: readonly StatementModel[]): string[] {
  const all = POLICY_WRITE_ACTIONS.map((entry) => entry.action);
  return [
    ...new Set(
      statements.flatMap((statement) =>
        statement.actions.filter((pattern) =>
          all.some((action) => matches(lower(pattern), action)),
        ),
      ),
    ),
  ];
}
function policyWriteViolations(model: StackModel, config: ProofGateConfig): Violation[] {
  const violations: Violation[] = [];
  const selfGranted = new Set<string>();
  for (const c of policyWriteCandidates(model, config)) {
    if (!(c.canWrite && c.reachesAfterWrite && c.notExempt)) continue;
    const key = `${c.principal.logicalId}|${c.bucketArn}`;
    if ((c.kind === "creation-grant" || c.kind === "credential-grant") && selfGranted.has(key))
      continue;
    if (c.kind === "self-grant") selfGranted.add(key);
    const actions = policyActionPatterns(c.write).join(", ");
    const P = c.principal.logicalId;
    const explanation =
      c.kind === "self-grant"
        ? `${P} can write a policy to its own role (${actions}), so it can give itself access to ${c.bucketArn} and every other bucket.`
        : c.kind === "creation-grant"
          ? `${P} can create a role and attach a policy to it (${actions}), so it can give a new role access to ${c.bucketArn} and every other bucket.`
          : c.kind === "credential-grant"
            ? `${P} can create credentials for an IAM user (${actions}), so it can act as a user that reaches ${c.bucketArn} and every other bucket.`
            : `${P} can rewrite the trust policy of ${c.target.logicalId} (${actions}); ${c.target.logicalId} can access protected bucket ${c.bucketArn}.`;
    violations.push({
      ruleId: RULE_ID_POLICY_WRITE,
      principalLogicalId: P,
      targetRoleLogicalId: c.target.logicalId,
      protectedBucketArn: c.bucketArn,
      sourcePaths: [
        ...new Set([...c.write, ...c.bucketAccess].map((statement) => statement.sourcePath)),
      ],
      explanation,
    });
  }
  return violations;
}
const isEscalation = (c: CandidatePath) =>
  c.passRole.length > 0 &&
  c.launch.length > 0 &&
  c.targetTrustsService &&
  c.bucketAccess.length > 0;
/** 起動の根拠になったアクションのパターンです（説明文用）。 */
function launchActionsOf(statements: readonly StatementModel[], service: string): string[] {
  const out = new Set<string>();
  for (const statement of statements) {
    for (const pattern of statement.actions) {
      if (
        LAUNCH_ENTRIES.some(
          ([action, values]) =>
            (values.includes(service) || values.includes(ANY_SERVICE)) &&
            matches(lower(pattern), action),
        )
      )
        out.add(pattern);
    }
  }
  return [...out];
}
/**
 * `iam:PassRole`と起動アクションの経路（PG-IAM-004の1つ目の形）だけを、起点・対象・バケットの組ごとに1件返します。
 * The PassRole paths only (the first shape of PG-IAM-004), one violation per principal, target, and bucket.
 */
function passRoleViolations(model: StackModel, config: ProofGateConfig): Violation[] {
  const violations: Violation[] = [];
  const seen = new Set<string>();
  for (const candidate of candidatePaths(model, config)) {
    if (!isEscalation(candidate)) continue;
    const { principal, target, bucketArn, service, passRole, launch, bucketAccess } = candidate;
    const key = JSON.stringify([principal.logicalId, target.logicalId, bucketArn]);
    if (seen.has(key)) continue;
    seen.add(key);
    violations.push({
      ruleId: RULE_ID,
      principalLogicalId: principal.logicalId,
      targetRoleLogicalId: target.logicalId,
      protectedBucketArn: bucketArn,
      sourcePaths: [
        ...new Set(
          [...passRole, ...launch, ...bucketAccess].map((statement) => statement.sourcePath),
        ),
      ],
      explanation: `${principal.logicalId} can pass role ${target.logicalId} to ${service} and launch it (${launchActionsOf(launch, service).join(", ")}); ${target.logicalId} trusts ${service} and can access protected bucket ${bucketArn}.`,
    });
  }
  return violations;
}
/**
 * 4条件をすべて満たす経路を、説明可能なViolationへ変換するTypeScript参照実装です。
 * 起点・対象・バケットの組ごとに1件です（最初に見つかったサービスで説明します）。
 * One violation per principal, target, and bucket, explained with the first service that gives a path.
 */
export function evaluate(model: StackModel, config: ProofGateConfig): Violation[] {
  const violations: Violation[] = passRoleViolations(model, config);
  for (const c of implicitCandidates(model, config)) {
    if (c.change.length === 0 || c.bucketAccess.length === 0) continue;
    const actions = new Set(
      c.change.flatMap((statement) =>
        statement.actions.filter((pattern) =>
          allowsAction({ ...statement, actions: [pattern] }, implicitActionsOf(c.resource)),
        ),
      ),
    );
    violations.push({
      ruleId: RULE_ID,
      principalLogicalId: c.principal.logicalId,
      targetRoleLogicalId: c.target.logicalId,
      protectedBucketArn: c.bucketArn,
      resourceLogicalId: c.resource.logicalId,
      sourcePaths: [
        ...new Set(
          [...c.change, ...c.bucketAccess]
            .map((statement) => statement.sourcePath)
            .concat(c.resource.sourcePath),
        ),
      ],
      explanation: `${c.principal.logicalId} can change ${c.resource.logicalId} (${[...actions].join(", ")}), which runs as ${c.target.logicalId}; ${c.target.logicalId} can access protected bucket ${c.bucketArn}.`,
    });
  }
  return [
    ...violations,
    ...policyWriteViolations(model, config),
    ...exposureViolations(model, config),
  ];
}
/**
 * 渡せて保護バケットに届くロールが、起動アクションの表のどの値にもないサービスを信頼しているときの指摘です（design 5.4）。
 * そのサービスが渡されたロールでコードを動かすかどうかをProofGateは判断できないため、PG-IAM-003にします。
 * A role that can be passed and reaches a protected bucket, and that trusts a service that appears in no value of the
 * launch table: ProofGate cannot tell whether that service runs code with a passed role (PG-IAM-003).
 */
export function unknownTrustFindings(
  model: StackModel,
  config: ProofGateConfig,
): UnsupportedFinding[] {
  const found = new Map<string, UnsupportedFinding>();
  for (const target of model.roles) {
    if (config.allowedPassRoleTargets?.includes(target.logicalId)) continue;
    const unknown = [...trustedServices(target)].filter((service) => !KNOWN_SERVICES.has(service));
    if (unknown.length === 0) continue;
    const passable = model.roles.some(
      (principal) =>
        principal.logicalId !== target.logicalId &&
        principal.statements.some((statement) => allowsPassRoleTarget(statement, target)),
    );
    const reaches = config.protectedBucketArns.some(
      (bucketArn) => bucketAccessStatements(target, bucketArn).length > 0,
    );
    if (!passable || !reaches) continue;
    for (const service of unknown) {
      found.set(`${target.logicalId}|${service}`, {
        sourcePath: `Resources.${target.logicalId}.Properties.AssumeRolePolicyDocument`,
        reason: `Role trusts ${service}, which ProofGate cannot tell runs code with a passed role`,
      });
    }
  }
  return [...found.values()];
}
/**
 * Leanの文字列リテラルにします。Leanが読めない文字（対になっていないサロゲート）は、黙って別の文字にせず、例外にします
 * （プラグインがPG-IAM-003として報告します）。
 * A Lean string literal. A character that Lean cannot read (a lone surrogate) is an error, never silently replaced
 * (the plugin reports it as PG-IAM-003).
 */
function leanString(value: string): string {
  if (/\p{Cs}/u.test(value)) {
    throw new Error(
      "A string of the model cannot be written as a Lean string (it holds a lone surrogate)",
    );
  }
  let out = '"';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === '"') out += '\\"';
    else if (char === "\\") out += "\\\\";
    else if (char === "\n") out += "\\n";
    else if (char === "\r") out += "\\r";
    else if (char === "\t") out += "\\t";
    else if (code < 0x20 || code === 0x7f) out += `\\x${code.toString(16).padStart(2, "0")}`;
    else out += char;
  }
  return `${out}"`;
}
/** 保護バケットのARNをLeanのモデルに書く形にします（小文字、末尾の`/`は1つ除く）。評価器の`bucketAccessStatements`と同じです。 */
const normalizeBucket = (arn: string) => lower(arn.replace(/\/$/, ""));
/**
 * アクションのパターンが、Leanの起動アクションの表を全件走査するかどうかです（`Eval.lean`の`entriesFor`）。
 * `*`だけは、表全体をそのまま返すので走査しません。サービス名の部分（最初の`:`の前）が、ワイルドカードを含む、または
 * `:`がないパターンは、全件を照合します。カーネルでは遅いので（`*`で13分以上）、その生成モジュールだけ`native_decide`にします。
 * Does the action pattern make Lean scan the whole launch table? `*` alone returns the table as it is. A pattern whose
 * service part (before the first `:`) holds a wildcard, or that has no `:`, is matched against every entry, which is slow
 * under the kernel, so that module alone uses `native_decide`.
 */
function scansWholeLaunchTable(pattern: string): boolean {
  if (pattern === "*") return false;
  const colon = pattern.indexOf(":");
  const wild = pattern.search(/[*?]/);
  return colon < 0 || (wild >= 0 && wild < colon);
}
/**
 * 渡せる組（主体Pが、対象Tのロールを`iam:PassRole`で渡せる。P≠Tで、Tは除外されていない）の数がこの値を超えると、カーネルでの
 * `findings`の評価が急に遅くなります。同じ形の合成モデルで測ると、渡せる組が20で約14秒、25で約28秒、40で約189秒、50で900秒
 * でも終わりませんでした（渡せる組がないと、ロール100個でも30秒）。超えるモデルは、最初から`native_decide`にします。
 * 方法は出力に表示します。値は測定に基づく目安で、プラグインの時間制限が最後の安全網です。
 * Above this number of passable pairs (P can pass the role of T; P is not T; T is not exempt) the kernel evaluation of
 * `findings` becomes slow very quickly: with the same shape of synthetic model, about 14 s for 20 pairs, 28 s for 25, 189 s
 * for 40, and not finished after 900 s for 50 (with no passable pair, 100 roles took 30 s). Such a model uses `native_decide`
 * from the start, and the method is shown in the output. The number is a rule of thumb from measurements; the time limit of
 * the plugin is the safety net.
 */
const KERNEL_PASSABLE_PAIR_LIMIT = 24;
function passablePairCount(model: StackModel, config: ProofGateConfig): number {
  let count = 0;
  for (const principal of model.roles) {
    for (const target of model.roles) {
      if (principal.logicalId === target.logicalId) continue;
      if (config.allowedPassRoleTargets?.includes(target.logicalId)) continue;
      if (principal.statements.some((statement) => allowsPassRoleTarget(statement, target)))
        count++;
    }
  }
  return count;
}
/** Leanのモデルに書く保護バケットのARNです（正規化して、重複を除く）。 The protected bucket ARNs of the Lean model, normalized and unique. */
const leanBuckets = (config: ProofGateConfig): string[] => [
  ...new Set(config.protectedBucketArns.map(normalizeBucket)),
];
/**
 * TypeScript評価器が見つけた`iam:PassRole`の経路を、Leanの`findings`と同じ形（主体、対象、正規化したバケットARN）と
 * 同じ順序（主体、対象、バケットの順）で返します。プラグインは、Leanが出力した一覧とこの一覧を比べます。
 * The PassRole paths that the TypeScript evaluator finds, in the form (principal, target, normalized bucket ARN) and the order
 * of Lean's `findings`. The plugin compares Lean's printed list with this one.
 */
export function leanExpectedFindings(
  model: StackModel,
  config: ProofGateConfig,
): (readonly [string, string, string])[] {
  const roleIndex = new Map(model.roles.map((role, index) => [role.logicalId, index]));
  const bucketIndex = new Map(leanBuckets(config).map((bucket, index) => [bucket, index]));
  return [
    ...new Map(
      passRoleViolations(model, config).map((violation) => {
        const triple = [
          violation.principalLogicalId,
          violation.targetRoleLogicalId,
          normalizeBucket(violation.protectedBucketArn),
        ] as const;
        return [JSON.stringify(triple), triple] as const;
      }),
    ).values(),
  ].sort(
    (a, b) =>
      (roleIndex.get(a[0]) ?? 0) - (roleIndex.get(b[0]) ?? 0) ||
      (roleIndex.get(a[1]) ?? 0) - (roleIndex.get(b[1]) ?? 0) ||
      (bucketIndex.get(a[2]) ?? 0) - (bucketIndex.get(b[2]) ?? 0),
  );
}
const leanPattern = (pattern: string) => `compile ${leanString(lower(pattern))}`;
function leanStatement(statement: StatementModel): string {
  return `⟨.${statement.effect === "Allow" ? "allow" : "deny"}, [${statement.actions.map(leanPattern).join(", ")}], [${statement.resources.map(leanPattern).join(", ")}]⟩`;
}
/**
 * ロールをLeanの値にします。`reachResources`は、保護バケットへの到達の判定に読むResourceの変換です。保護バケットのARNに
 * ワイルドカードがあるとき、評価器は`_generated_<ID>`を`*`として読みます（到達の判定だけ）。変わるStatementがなければ、
 * 全用途で同じ`Role.plain`です。変わるなら、到達用のStatementの列（`reach`）を別に持ちます。
 * The role as a Lean value. `reachResources` is the transformation of Resources read for access to a protected bucket (the
 * evaluator reads `_generated_<ID>` as `*` there when a protected ARN has a wildcard). If no statement changes, the role is
 * `Role.plain`; otherwise it carries a separate statement list `reach`.
 */
function leanRole(role: RoleModel, reachResources: (resource: string) => string): string {
  const name = role.roleName === undefined ? "none" : `some ${leanString(lower(role.roleName))}`;
  const id = leanString(role.logicalId);
  const idLower = leanString(lower(role.logicalId));
  const trusts = `[${role.trustServices.map((service) => leanString(normalizeService(service))).join(", ")}]`;
  const statements = role.statements.map(leanStatement);
  const reach = role.statements.map((statement) =>
    leanStatement({ ...statement, resources: statement.resources.map(reachResources) }),
  );
  const list = (items: readonly string[]) => `[${items.join(",\n     ")}]`;
  return reach.every((text, index) => text === statements[index])
    ? `  Role.plain ${id} ${idLower} (${name}) ${trusts}\n    ${list(statements)}`
    : `  ⟨${id}, ${idLower}, ${name}, ${trusts},\n    ${list(statements)},\n    ${list(reach)}⟩`;
}
/**
 * モデルをLeanの値として書き、`iam:PassRole`の経路の指摘をLeanに計算させ、TypeScriptの一覧と等しいことを定理にします
 * （spec proofgate-lean-evaluator, design 5.5）。安全なら、規則`EscalatesTo`がどのロールにも成り立たない定理にします。
 * 危険なら、一覧が等しい定理と、規則が成り立つ定理にします。`iam:PassRole`の要らない経路とIAMを書き換える経路は、
 * 従来どおりBooleanの行を書きます。
 * `#eval`のマーカー（`PROOFGATE_SAFE`、`PROOFGATE_UNSAFE`、`PROOFGATE_METHOD`、`PROOFGATE_FINDING`）は、プラグインが
 * 「定理が偽」と「Lean自体の実行失敗」を区別し、診断に両方の一覧を載せるために使います。判定の根拠は定理です。
 * Writes the model as a Lean value, has Lean compute the PassRole findings, and states them equal to the TypeScript list.
 * Safe: the rule `EscalatesTo` holds for no role. Unsafe: the lists are equal, and the rule holds for the first finding.
 * The paths without `iam:PassRole` and the IAM-writing paths keep their Boolean rows. The `#eval` markers let the plugin
 * tell a false theorem from a failure to run and print both lists; the theorems are the evidence.
 */
export function generateLean(
  model: StackModel,
  config: ProofGateConfig,
  options?: { readonly native?: boolean },
): string {
  // 保護バケットのARNにワイルドカードがあると、評価器はResourceの`_generated_<ID>`を`*`として読みます（到達の判定だけ）。
  // すべての保護バケットがそうなら、到達用のStatementの列（`reach`）に反映します。混ざっていて、変わるResourceがあるときは、
  // Leanのモデルに1つの`reach`では書けないため、例外にします（プラグインがPG-IAM-003にします）。
  // With a wildcard in a protected bucket ARN the evaluator reads `_generated_<ID>` in a Resource as `*`, for bucket access
  // only. If every protected ARN has one, the statement list `reach` carries it. A mix, with a Resource that would change,
  // cannot be written with one `reach`, so it is an error (the plugin reports PG-IAM-003).
  const wildcards = config.protectedBucketArns.map((arn) => /[*?]/.test(arn));
  const readGeneratedAsStar = wildcards.length > 0 && wildcards.every(Boolean);
  const generatedName = new RegExp(GENERATED_NAME.source);
  if (
    wildcards.some(Boolean) &&
    !readGeneratedAsStar &&
    model.roles.some((role) =>
      role.statements.some((statement) => statement.resources.some((r) => generatedName.test(r))),
    )
  ) {
    throw new Error(
      "Protected bucket ARNs with and without a wildcard are mixed and a Resource refers to an unnamed resource (_generated_...): this combination cannot be written as a Lean model",
    );
  }
  const reachResources = (resource: string) =>
    readGeneratedAsStar ? resource.replace(GENERATED_NAME, "*") : resource;
  const buckets = leanBuckets(config);
  const expected = leanExpectedFindings(model, config);
  const leanModel = `⟨[\n${model.roles.map((role) => leanRole(role, reachResources)).join(",\n")}\n  ], [${buckets.map(leanString).join(", ")}], [${(config.allowedPassRoleTargets ?? []).map(leanString).join(", ")}]⟩`;
  const expectedList = `[${expected.map((triple) => `(${triple.map(leanString).join(", ")})`).join(", ")}]`;
  const native =
    options?.native === true ||
    model.roles.some((role) =>
      role.statements.some(
        (statement) =>
          statement.effect === "Allow" && statement.actions.some(scansWholeLaunchTable),
      ),
    ) ||
    passablePairCount(model, config) > KERNEL_PASSABLE_PAIR_LIMIT;
  const method = native ? "native_decide" : "kernel";
  const tactic = native ? "native_decide" : "decide +kernel";
  const implicit = implicitCandidates(model, config);
  // 公開された主体の行も、同じ形の3つ目の一覧に入れます（上のコメントを参照）。
  const policyWrite = [
    ...policyWriteCandidates(model, config),
    ...exposureCandidates(model, config),
  ];
  const implicitRows = implicit.map(
    ({ principal, resource, target, bucketArn, change, bucketAccess }) =>
      `{ principal := ${leanString(principal.logicalId)}, resource := ${leanString(resource.logicalId)}, target := ${leanString(target.logicalId)}, protectedResource := ${leanString(bucketArn)}, canChange := ${change.length > 0}, runsAsTarget := true, targetCanAccess := ${bucketAccess.length > 0} }`,
  );
  const policyRows = policyWrite.map(
    ({ kind, principal, target, bucketArn, canWrite, reachesAfterWrite, notExempt }) =>
      `{ principal := ${leanString(principal.logicalId)}, target := ${leanString(target.logicalId)}, protectedResource := ${leanString(bucketArn)}, shape := ${leanString(kind)}, canWrite := ${canWrite}, reachesAfterWrite := ${reachesAfterWrite}, notExempt := ${notExempt} }`,
  );
  // この2つの形は、行の3つのBooleanの論理積です（Security.leanの定義と同じ）。定理は、その積の結果を述べます。
  const implicitSafe = !implicit.some((c) => c.change.length > 0 && c.bucketAccess.length > 0);
  const policySafe = !policyWrite.some((c) => c.canWrite && c.reachesAfterWrite && c.notExempt);
  const first = expected[0];
  const rule =
    first === undefined
      ? "theorem generatedStackIsSafe : ∀ P ∈ generatedModel.roles, ∀ T, ∀ b ∈ generatedModel.buckets,\n    ¬ EscalatesTo generatedModel P T b :=\n  (safe_iff generatedModel).mp generatedFindings"
      : `theorem generatedStackIsUnsafe : ∃ P ∈ generatedModel.roles, ∃ T ∈ generatedModel.roles, ∃ b ∈ generatedModel.buckets,\n    EscalatesTo generatedModel P T b := by\n  obtain ⟨P, hP, T, hT, b, hb, _, h⟩ := (findings_iff generatedModel (${first.map(leanString).join(", ")})).mp\n    (by rw [generatedFindings]; simp [generatedExpected])\n  exact ⟨P, hP, T, hT, b, hb, h⟩`;
  return [
    "import ProofGate.Security",
    "import ProofGate.Eval",
    "",
    "open ProofGate.Spec ProofGate.Glob ProofGate.Eval",
    "",
    // The list of rows of the two Boolean shapes has one row per pair of roles; with the default limit Lean cannot read about
    // 50 roles ("maximum recursion depth"; 1.2.0 had the same limit). Raising the limit does not change what is checked.
    "set_option maxRecDepth 100000",
    "",
    `def generatedModel : Model := ${leanModel}`,
    "",
    `def generatedExpected : List (String × String × String) := ${expectedList}`,
    "",
    `def generatedImplicit : List ProofGate.ImplicitPath := [${implicitRows.join(",\n  ")}]`,
    "",
    `def generatedPolicyWrite : List ProofGate.PolicyWritePath := [${policyRows.join(",\n  ")}]`,
    "",
    `theorem generatedModelWellFormed : WellFormed generatedModel := by\n  decide +kernel`,
    "",
    `theorem generatedFindings : findings generatedModel = generatedExpected := by\n  ${tactic}`,
    "",
    rule,
    "",
    `theorem generatedImplicitVerdict : ProofGate.safeImplicit generatedImplicit = ${implicitSafe} := by\n  decide +kernel`,
    "",
    `theorem generatedPolicyWriteVerdict : ProofGate.safePolicyWrite generatedPolicyWrite = ${policySafe} := by\n  decide +kernel`,
    "",
    `#eval IO.println "PROOFGATE_METHOD ${method}"`,
    `#eval (findings generatedModel).forM fun (p, t, b) => IO.println s!"PROOFGATE_FINDING\\t{p}\\t{t}\\t{b}"`,
    `#eval if (findings generatedModel).isEmpty && ProofGate.safeImplicit generatedImplicit && ProofGate.safePolicyWrite generatedPolicyWrite then "PROOFGATE_SAFE" else "PROOFGATE_UNSAFE"`,
    "",
  ].join("\n");
}
