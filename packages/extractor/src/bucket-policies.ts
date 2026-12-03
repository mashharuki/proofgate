import type { ExposureModel, UnsupportedFinding } from "@proofgate-cdk/model";
import { type ResolveContext, resolveResources, resolveValue } from "./resolve.js";

/**
 * バケットポリシー（`AWS::S3::BucketPolicy`）の、公開されたStatementを読みます（spec proofgate-coverage-expansion, Step 4）。
 * `Effect: Allow`で、`Principal`が`"*"`か`{"AWS": "*"}`のStatementは、サインインしていない人を含む全員にアクションを与えます
 * （S3ユーザーガイド、IAMユーザーガイド）。`Condition`、`NotPrincipal`、読めない`Principal`を持つStatementは、条件を評価しないため、
 * `conditional`の印を付けて残します。評価側が、保護バケットに届くときだけ拒否します。Denyと、名前のあるプリンシパル
 * （アカウント、ロール、サービス、正規ユーザー）のAllowは、この段階では読みません。
 * Reads the public statements of bucket policies. An `Allow` with `Principal` `"*"` or `{"AWS": "*"}` gives everyone, including
 * callers that are not signed in, the actions of the statement. A statement with a `Condition`, a `NotPrincipal`, or a
 * `Principal` that cannot be read is kept and flagged `conditional`: the condition is not evaluated, and the evaluator rejects
 * it only when it reaches a protected bucket. A `Deny`, and an `Allow` for a named principal, are not read in this step.
 */
type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const strings = (value: unknown): string[] | undefined =>
  typeof value === "string"
    ? [value]
    : Array.isArray(value) && value.every((entry) => typeof entry === "string")
      ? value
      : undefined;

/** `public`は全員、`named`は名前のあるプリンシパルだけ、`unknown`は読めません。 */
type PrincipalKind = "public" | "named" | "unknown";

function principalKind(principal: unknown, context: ResolveContext): PrincipalKind {
  if (principal === "*") return "public";
  if (!isObject(principal) || Object.keys(principal).length === 0) return "unknown";
  let unreadable = false;
  for (const [type, value] of Object.entries(principal)) {
    for (const entry of Array.isArray(value) ? value : [value]) {
      const alternatives = resolveValue(entry, context);
      // リテラルの"*"、または`*`に解決される値は、全員です。読めない値は、あとで不明として扱います。
      if (alternatives === undefined) unreadable = true;
      else if (type === "AWS" && alternatives.includes("*")) return "public";
    }
  }
  return unreadable ? "unknown" : "named";
}

export function parseBucketPolicies(
  resources: Readonly<Record<string, unknown>>,
  context: ResolveContext,
  unsupported: UnsupportedFinding[],
): ExposureModel[] {
  const found: ExposureModel[] = [];
  for (const [logicalId, raw] of Object.entries(resources)) {
    if (!isObject(raw) || raw.Type !== "AWS::S3::BucketPolicy") continue;
    const base = `Resources.${logicalId}.Properties.PolicyDocument`;
    const properties = isObject(raw.Properties) ? raw.Properties : {};
    const document = properties.PolicyDocument;
    if (!isObject(document) || !Array.isArray(document.Statement)) {
      unsupported.push({
        sourcePath: base,
        reason: "PolicyDocument.Statement of a bucket policy must be an array",
      });
      continue;
    }
    document.Statement.forEach((statement: unknown, index: number) => {
      const sourcePath = `${base}.Statement[${index}]`;
      if (!isObject(statement)) {
        unsupported.push({ sourcePath, reason: "Statement must be an object" });
        return;
      }
      if (statement.Effect !== "Allow" && statement.Effect !== "Deny") {
        unsupported.push({
          sourcePath: `${sourcePath}.Effect`,
          reason: "Effect must be Allow or Deny",
        });
        return;
      }
      // Denyは、アクセスを減らすだけなので、読みません（無視すると指摘が増える側です）。
      if (statement.Effect === "Deny") return;
      const notPrincipal = "NotPrincipal" in statement;
      const kind = notPrincipal ? "unknown" : principalKind(statement.Principal, context);
      if (kind === "named") return;
      for (const key of ["NotAction", "NotResource"] as const) {
        if (key in statement)
          unsupported.push({
            sourcePath: `${sourcePath}.${key}`,
            reason: `${key} is not supported`,
          });
      }
      if ("NotAction" in statement || "NotResource" in statement) return;
      const actions = strings(statement.Action);
      const resolved = resolveResources(statement.Resource, context);
      if (!actions || !resolved) {
        unsupported.push({
          sourcePath,
          reason: "Action and Resource must be literal strings or arrays of strings",
        });
        return;
      }
      found.push({
        logicalId,
        kind: "s3-bucket-policy",
        statements: [{ effect: "Allow", actions, resources: resolved, sourcePath }],
        ...(kind === "unknown" || "Condition" in statement ? { conditional: true } : {}),
        sourcePath,
      });
    });
  }
  return found;
}
