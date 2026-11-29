// 「Action and Resource must be literal strings or arrays of strings」の指摘に、どちらが読めないか、どの関数が読めないかを
// 添えます（2026-11-29）。理由の文と判定は変えず、ヒントの後ろに足します。
// Says which of Action and Resource is unreadable, and which function is not read, for the finding "Action and Resource must be
// literal strings or arrays of strings". The reason and the verdict do not change; the sentence is added after the hint.
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
/** `Resources.R.Properties.Policies[0].PolicyDocument.Statement[1]`のような道筋で、テンプレートの値を取り出します。 */
function at(template: unknown, path: string): unknown {
  let value: unknown = template;
  for (const step of path.split(/\.|(?=\[)/)) {
    if (step === "") continue;
    const index = /^\[(\d+)\]$/.exec(step);
    if (index !== null) value = Array.isArray(value) ? value[Number(index[1])] : undefined;
    else value = isObject(value) ? value[step] : undefined;
    if (value === undefined) return undefined;
  }
  return value;
}
/** リゾルバが読む関数です（`packages/extractor/src/resolve.ts`）。ここにないものが、読まれない関数です。 */
const READ_FUNCTIONS = new Set([
  "Ref",
  "Fn::GetAtt",
  "Fn::Join",
  "Fn::Sub",
  "Fn::Select",
  "Fn::Split",
]);
const inTemplate = (resources: unknown, id: unknown): boolean =>
  typeof id === "string" && isObject(resources) && Object.hasOwn(resources, id);
/** 値の中で、最初に見つかった「読まれないもの」を、`Resource uses`の後ろに続く句で返します。 */
function firstUnread(value: unknown, resources: unknown): string | undefined {
  if (typeof value === "string") return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstUnread(item, resources);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isObject(value)) return "a value that is not a string or an intrinsic function";
  const keys = Object.keys(value);
  const key = keys[0];
  if (keys.length !== 1 || key === undefined) return "an object that is not an intrinsic function";
  if (!READ_FUNCTIONS.has(key)) return `${key}, which is not read`;
  const argument = value[key];
  if (key === "Ref") {
    if (typeof argument !== "string") return "Ref with a value that is not a name";
    if (argument.startsWith("AWS::")) {
      return argument === "AWS::NoValue" ? "Ref AWS::NoValue, which is not read" : undefined;
    }
    return inTemplate(resources, argument)
      ? undefined
      : `Ref ${argument}, which is not a resource of this template (a parameter, for example)`;
  }
  if (key === "Fn::Sub" && Array.isArray(argument))
    return "Fn::Sub with a variable map, which is not read";
  if (key === "Fn::GetAtt") {
    const id = Array.isArray(argument)
      ? argument[0]
      : typeof argument === "string"
        ? argument.split(".")[0]
        : undefined;
    return inTemplate(resources, id)
      ? undefined
      : `Fn::GetAtt of ${typeof id === "string" ? id : "a value that is not a name"}, which is not a resource of this template`;
  }
  return firstUnread(argument, resources);
}
/**
 * その文の`Action`と`Resource`のうち、読めない方を述べる文です。見つけられなければundefinedです（ヒントは、元のままです）。
 * The sentence that says which of Action and Resource is unreadable in that statement, or undefined.
 */
export function unreadableDetail(template: unknown, sourcePath: string): string | undefined {
  const statement = at(template, sourcePath);
  if (!isObject(statement)) return undefined;
  const action = statement.Action;
  const literal =
    typeof action === "string" ||
    (Array.isArray(action) && action.every((item) => typeof item === "string"));
  if (!literal) return "In this statement, Action is not a literal string.";
  const resources = isObject(template) ? template.Resources : undefined;
  const unread = firstUnread(statement.Resource, resources);
  return unread === undefined ? undefined : `In this statement, Resource uses ${unread}.`;
}
