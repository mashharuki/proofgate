import type { ExposureModel, RoleModel } from "@proofgate-cdk/model";
import type { ResolveContext } from "./resolve.js";
import { identifyRole } from "./resources.js";

/**
 * 公開された主体がロールの資格情報を得られる設定を読みます（spec proofgate-coverage-expansion, Step 3）。今は、CognitoのIDプールの
 * ゲスト（認証なし）ロールだけです。ゲストを許可しないプールは、モデルに入れません。読めない値は、ゲストを許可するものとして読みます
 * （指摘が増える側です）。ロールを特定できないときは推測せず、`roleUnknown`にします。
 * Reads the settings through which a public principal gets the credentials of a role: the guest (unauthenticated) role of a Cognito
 * identity pool. A pool that does not allow guests is left out; a value that cannot be read counts as allowing (more findings).
 * A role that cannot be identified is never guessed: `roleUnknown`.
 */
type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `AllowUnauthenticatedIdentities`が、はっきりfalseのときだけfalseです。 */
function allowsGuests(pool: JsonObject): boolean {
  const properties = isObject(pool.Properties) ? pool.Properties : {};
  const value = properties.AllowUnauthenticatedIdentities;
  return !(value === false || value === "false");
}

export function parseExposures(
  resources: Readonly<Record<string, unknown>>,
  roles: ReadonlyMap<string, RoleModel>,
  context: ResolveContext,
): ExposureModel[] {
  const found: ExposureModel[] = [];
  for (const [logicalId, raw] of Object.entries(resources)) {
    if (!isObject(raw) || raw.Type !== "AWS::Cognito::IdentityPoolRoleAttachment") continue;
    const properties = isObject(raw.Properties) ? raw.Properties : {};
    const roleMap = properties.Roles;
    // `Roles`がなければ、ロールは結び付けられていません。読めない値は、ロールを特定できないものとして扱います。
    if (roleMap === undefined) continue;
    const unreadable =
      !isObject(roleMap) || Object.keys(roleMap).some((k) => k.startsWith("Fn::") || k === "Ref");
    const guestRole = !unreadable && isObject(roleMap) ? roleMap.unauthenticated : undefined;
    if (!unreadable && guestRole === undefined) continue;
    // プール: テンプレート内のプールへの`Ref`ならそのプール、それ以外は読めないので、ゲストを許可するものとして読みます。
    const poolRef = properties.IdentityPoolId;
    const poolId =
      isObject(poolRef) && Object.keys(poolRef).length === 1 && typeof poolRef.Ref === "string"
        ? poolRef.Ref
        : undefined;
    const poolResource =
      poolId !== undefined && Object.hasOwn(resources, poolId) ? resources[poolId] : undefined;
    const pool =
      isObject(poolResource) && poolResource.Type === "AWS::Cognito::IdentityPool"
        ? poolResource
        : undefined;
    if (pool !== undefined && !allowsGuests(pool)) continue;
    const roleLogicalId = unreadable ? undefined : identifyRole(guestRole, roles, context);
    found.push({
      logicalId,
      kind: "cognito-guest-role",
      ...(pool === undefined ? {} : { poolLogicalId: poolId as string }),
      ...(roleLogicalId === undefined ? { roleUnknown: true } : { roleLogicalId }),
      sourcePath: `Resources.${logicalId}.Properties.Roles${unreadable ? "" : ".unauthenticated"}`,
    });
  }
  return found.sort((a, b) => a.logicalId.localeCompare(b.logicalId));
}
