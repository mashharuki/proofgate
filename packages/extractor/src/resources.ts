import type { ResourceModel, RoleModel } from "@proofgate-cdk/model";
import { type ResolveContext, resolveValue } from "./resolve.js";
import { ROLE_BEARING, type RoleBearingType } from "./role-bearing.js";

/**
 * ロールで動くリソース（Lambda関数、CodeBuildプロジェクト、Step Functionsのステートマシン、spec proofgate-coverage-expansionの
 * EC2、ECS、SageMaker、App Runner、Batch、Bedrock AgentCore）を読みます（spec proofgate-implicit-role-paths, 設計2と3）。
 * このリソースを変更できる主体は、`iam:PassRole`なしで、そのロールでコードを動かせます。ロールを特定できないときは推測せず、
 * `roleUnknown`にします。拒否するかどうかは評価側が決めます。
 * Reads the role-bearing resources. A role that cannot be identified is never guessed: `roleUnknown`.
 */
type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const ROLE_ARN = /^arn:(?:aws|aws-cn|aws-us-gov):iam::[^:]*:role\/(.+)$/;
const PROFILE_ARN = /^arn:(?:aws|aws-cn|aws-us-gov):iam::[^:]*:instance-profile\/(.+)$/;
const GENERATED_PREFIX = "_generated_";

/** ロール名（名前がなければ不透明な名前）から、テンプレート内のロールを探します。 */
const roleNamed = (name: string, roles: ReadonlyMap<string, RoleModel>): string | undefined =>
  [...roles.values()].find(
    (role) => (role.roleName ?? `${GENERATED_PREFIX}${role.logicalId}`) === name,
  )?.logicalId;

/** ロールの値から、テンプレート内のロールを特定します。特定できなければundefinedです。 */
export function identifyRole(
  value: unknown,
  roles: ReadonlyMap<string, RoleModel>,
  context: ResolveContext,
): string | undefined {
  if (isObject(value) && Object.keys(value).length === 1 && "Fn::GetAtt" in value) {
    const target = value["Fn::GetAtt"];
    if (Array.isArray(target) && target.length === 2 && target[1] === "Arn") {
      const id = target[0];
      return typeof id === "string" && roles.has(id) ? id : undefined;
    }
    return undefined;
  }
  const alternatives = resolveValue(value, context);
  if (alternatives === undefined || alternatives.length === 0) return undefined;
  const found = new Set<string>();
  for (const alternative of alternatives) {
    const name = ROLE_ARN.exec(alternative)?.[1];
    if (name === undefined) return undefined;
    const match = roleNamed(name, roles);
    if (match === undefined) return undefined;
    found.add(match);
  }
  return found.size === 1 ? [...found][0] : undefined;
}

/** テンプレート内のインスタンスプロファイルです。 */
const profileOf = (
  resources: Readonly<Record<string, unknown>>,
  logicalId: string,
): JsonObject | undefined => {
  const raw = Object.hasOwn(resources, logicalId) ? resources[logicalId] : undefined;
  return isObject(raw) && raw.Type === "AWS::IAM::InstanceProfile" ? raw : undefined;
};

/** インスタンスプロファイルのロール（1つだけ、ローカルのロールへの`Ref`か、リテラルの名前）です。 */
function profileRole(
  profile: JsonObject,
  roles: ReadonlyMap<string, RoleModel>,
): string | undefined {
  const list = isObject(profile.Properties) ? profile.Properties.Roles : undefined;
  if (!Array.isArray(list) || list.length !== 1) return undefined;
  const entry: unknown = list[0];
  if (isObject(entry) && Object.keys(entry).length === 1 && typeof entry.Ref === "string") {
    return roles.has(entry.Ref) ? entry.Ref : undefined;
  }
  return typeof entry === "string" ? roleNamed(entry, roles) : undefined;
}

/** リテラルの名前のプロファイル（名前がなければ不透明な名前）を探し、そのロールを返します。 */
function roleOfProfileNamed(
  name: string,
  resources: Readonly<Record<string, unknown>>,
  roles: ReadonlyMap<string, RoleModel>,
): string | undefined {
  const matches = Object.keys(resources).filter((id) => {
    const profile = profileOf(resources, id);
    if (profile === undefined) return false;
    const own = isObject(profile.Properties) ? profile.Properties.InstanceProfileName : undefined;
    return (own === undefined ? `${GENERATED_PREFIX}${id}` : own) === name;
  });
  if (matches.length !== 1) return undefined;
  const profile = profileOf(resources, matches[0] as string);
  return profile === undefined ? undefined : profileRole(profile, roles);
}

/** インスタンスプロファイルの名前の値（`Ref`か、リテラルの名前）から、ロールを特定します。 */
function roleOfProfileName(
  value: unknown,
  resources: Readonly<Record<string, unknown>>,
  roles: ReadonlyMap<string, RoleModel>,
): string | undefined {
  if (isObject(value) && Object.keys(value).length === 1 && typeof value.Ref === "string") {
    const profile = profileOf(resources, value.Ref);
    return profile === undefined ? undefined : profileRole(profile, roles);
  }
  return typeof value === "string" && value.length > 0
    ? roleOfProfileNamed(value, resources, roles)
    : undefined;
}

/** 起動テンプレートの`IamInstanceProfile`（`Arn`か`Name`のどちらか1つ）から、ロールを特定します。 */
function roleOfLaunchTemplateProfile(
  value: unknown,
  resources: Readonly<Record<string, unknown>>,
  roles: ReadonlyMap<string, RoleModel>,
): string | undefined {
  if (!isObject(value)) return undefined;
  const keys = Object.keys(value);
  if (keys.length !== 1) return undefined;
  if (keys[0] === "Name") return roleOfProfileName(value.Name, resources, roles);
  if (keys[0] !== "Arn") return undefined;
  const arn = value.Arn;
  if (isObject(arn) && Object.keys(arn).length === 1 && "Fn::GetAtt" in arn) {
    const target = arn["Fn::GetAtt"];
    if (!Array.isArray(target) || target.length !== 2 || target[1] !== "Arn") return undefined;
    const profile = typeof target[0] === "string" ? profileOf(resources, target[0]) : undefined;
    return profile === undefined ? undefined : profileRole(profile, roles);
  }
  const name = typeof arn === "string" ? PROFILE_ARN.exec(arn)?.[1] : undefined;
  return name === undefined ? undefined : roleOfProfileNamed(name, resources, roles);
}

/** プロパティの道筋の値です。途中がintrinsicなどで読めなければunreadableです。 */
type Lookup =
  | { readonly state: "absent" }
  | { readonly state: "value"; readonly value: unknown }
  | { readonly state: "unreadable" };
const isIntrinsic = (value: JsonObject): boolean =>
  Object.keys(value).some((key) => key === "Ref" || key.startsWith("Fn::"));
function lookup(properties: JsonObject, path: readonly string[]): Lookup {
  let current: unknown = properties;
  for (const key of path) {
    if (!isObject(current) || isIntrinsic(current)) return { state: "unreadable" };
    if (!Object.hasOwn(current, key)) return { state: "absent" };
    current = current[key];
  }
  return { state: "value", value: current };
}

/** リソースのロールです。noneはロールのないリソース（モデルに入れません）、unknownは特定できないロールです。 */
function roleOf(
  bearing: RoleBearingType,
  properties: JsonObject,
  resources: Readonly<Record<string, unknown>>,
  roles: ReadonlyMap<string, RoleModel>,
  context: ResolveContext,
): string | "none" | "unknown" {
  if (bearing.unreadableIf?.some((key) => Object.hasOwn(properties, key))) return "unknown";
  const found = lookup(properties, bearing.role.path);
  if (found.state === "unreadable") return "unknown";
  if (found.state === "absent") return bearing.missingRole;
  const id =
    bearing.role.from === "role"
      ? identifyRole(found.value, roles, context)
      : bearing.role.from === "instance-profile"
        ? roleOfProfileName(found.value, resources, roles)
        : roleOfLaunchTemplateProfile(found.value, resources, roles);
  return id ?? "unknown";
}

/** 名前の項目です。物理名のプロパティがない種類は、generatedなら不透明な名前、unknownならどの名前でもありえます。 */
function nameFields(
  bearing: RoleBearingType,
  properties: JsonObject,
): { name?: string; nameUnknown?: true } {
  if (bearing.nameProperty === undefined) {
    return bearing.name === "unknown" ? { nameUnknown: true } : {};
  }
  const rawName = properties[bearing.nameProperty];
  if (typeof rawName === "string" && rawName.length > 0) return { name: rawName };
  return rawName === undefined ? {} : { nameUnknown: true };
}

export function parseRoleBearingResources(
  resources: Readonly<Record<string, unknown>>,
  roles: ReadonlyMap<string, RoleModel>,
  context: ResolveContext,
): ResourceModel[] {
  const found: ResourceModel[] = [];
  for (const [logicalId, raw] of Object.entries(resources)) {
    if (!isObject(raw) || typeof raw.Type !== "string") continue;
    const bearing = Object.hasOwn(ROLE_BEARING, raw.Type) ? ROLE_BEARING[raw.Type] : undefined;
    if (bearing === undefined) continue;
    const properties = isObject(raw.Properties) ? raw.Properties : {};
    const role = roleOf(bearing, properties, resources, roles, context);
    if (role === "none") continue;
    found.push({
      logicalId,
      kind: bearing.kind,
      ...nameFields(bearing, properties),
      ...(role === "unknown" ? { roleUnknown: true } : { roleLogicalId: role }),
      sourcePath: `Resources.${logicalId}.Properties.${bearing.role.path.join(".")}`,
    });
  }
  return found.sort((a, b) => a.logicalId.localeCompare(b.logicalId));
}
