import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluate,
  generateLean,
  leanExpectedFindings,
  unknownRoleFindings,
  unknownTrustFindings,
} from "@proofgate-cdk/core";
import { extractStack } from "@proofgate-cdk/extractor";
import {
  type ProofGateConfig,
  RULE_ID,
  RULE_ID_EXPOSURE,
  RULE_ID_POLICY_WRITE,
} from "@proofgate-cdk/model";
import type {
  IPolicyValidationContext,
  IPolicyValidationPlugin,
  PolicyValidationPluginReport,
  PolicyViolationBeta1,
} from "aws-cdk-lib";
import { unreadableDetail } from "./detail.js";

/**
 * 未対応構文の理由に付ける、短いヒントです（spec proofgate-real-stack-validation, Task 12）。
 * 文を足すだけで、理由の文と、受理・拒否の判定は変えません。ヒントは固定の区切りの後に置きます。
 * 句点のない文（descriptionの理由）には". Hint: "、句点で終わる文（fix）には" Hint: "でつなぎます。
 * The separator is ". Hint: " after a text without a final period (the reason), and " Hint: " after a sentence.
 * Short hints for unsupported-syntax reasons. Additive only; the reason text and the verdict do not change.
 * The order matters: the first entry whose key is contained in the reason wins.
 */
const HINTS: readonly (readonly [string, string])[] = [
  [
    "Managed policies",
    "ProofGate reads only the AWS managed policies AWSLambdaBasicExecutionRole, AWSLambdaVPCAccessExecutionRole, AmazonAPIGatewayPushToCloudWatchLogs, AmazonSSMManagedInstanceCore, AWSGlueServiceRole, AWSBackupServiceRolePolicyForBackup, and AWSBackupServiceRolePolicyForRestores. Other managed policies cannot be checked yet.",
  ],
  [
    "must be literal strings",
    "ProofGate reads a Resource written as a literal, Fn::Join, Fn::Sub without a variable map, the pseudo-parameters AWS::Partition, AWS::Region, AWS::AccountId, and AWS::URLSuffix, or Ref and Fn::GetAtt of a resource in the same template. Parameters, Fn::Sub with a variable map, Fn::ImportValue, Fn::If, and other functions are not read. Action must be literal.",
  ],
  [
    "IAM policy variables",
    "IAM policy variables are not evaluated. Write the resource without the variable.",
  ],
];
/** 権限Statementの`Condition`だけに付けるヒントです（信頼ポリシーの理由は別の文です）。 */
const PERMISSION_CONDITION = "Condition is not supported";
function withHint(text: string, reason: string, detail?: string): string {
  const hint =
    reason === PERMISSION_CONDITION
      ? "A Condition on a permission statement is not evaluated, so ProofGate cannot tell when the statement applies."
      : HINTS.find(([key]) => reason.includes(key))?.[1];
  if (hint === undefined) return text;
  return `${text}${text.endsWith(".") ? "" : "."} Hint: ${hint}${detail === undefined ? "" : ` ${detail}`}`;
}

/** CDKプラグインの設定です。leanDirectoryはテストや特殊な配置でだけ上書きします。 */
export interface ProofGateValidatorProps extends ProofGateConfig {
  readonly leanDirectory?: string;
  /**
   * カーネルでの検査に許す秒数です（既定60）。超えたら、そのLeanプロセスを止めて、`native_decide`で検査し直します。
   * Seconds allowed for the kernel check (default 60). When it is exceeded, the Lean process is stopped and the module is
   * checked again with `native_decide`.
   */
  readonly leanKernelTimeoutSeconds?: number;
  /**
   * `native_decide`での検査に許す秒数です（既定300）。超えたら止めて、`PG-IAM-003`にします。
   * Seconds allowed for a check with `native_decide` (default 300). When it is exceeded, the process is stopped and the
   * stack is rejected with `PG-IAM-003`.
   */
  readonly leanNativeTimeoutSeconds?: number;
}
const DEFAULT_KERNEL_TIMEOUT_SECONDS = 60;
const DEFAULT_NATIVE_TIMEOUT_SECONDS = 300;

/** Leanが計算した`iam:PassRole`の経路の指摘（主体、対象、バケット）です。 */
type LeanFinding = readonly [string, string, string];
/**
 * Leanの実行結果です。`checked`は、すべての定理が検査を通り（終了コード0）、マーカーがそろった場合だけです。
 * `unconfirmed`は、マーカーはあるが定理のどれかが成り立たなかった場合です（Leanの一覧とTypeScriptの一覧が違う、または
 * カーネルの検査が終わらなかった）。`error`は、Lean自体が動かなかった場合で、定理の拒否とは区別します。
 * The result of a Lean run. `checked`: every theorem passed (exit 0) and the markers are there. `unconfirmed`: markers are
 * there but a theorem did not hold. `error`: Lean did not run, which is not the same as Lean rejecting a theorem.
 */
type LeanResult =
  | {
      readonly status: "checked";
      readonly safe: boolean;
      readonly method: string;
      readonly findings: readonly LeanFinding[];
    }
  | {
      readonly status: "unconfirmed";
      readonly safe: boolean;
      readonly findings: readonly LeanFinding[];
      readonly diagnostic: string;
    }
  | { readonly status: "timeout"; readonly seconds: number }
  | { readonly status: "error"; readonly diagnostic: string };

const FINDING_LINE = /^PROOFGATE_FINDING\t([^\t\n]*)\t([^\t\n]*)\t([^\n]*)$/gm;
const METHOD_LINE = /^PROOFGATE_METHOD (kernel|native_decide)\s*$/m;
const formatFindings = (list: readonly LeanFinding[]): string =>
  list.length === 0 ? "(none)" : list.map(([p, t, b]) => `${p} -> ${t} (${b})`).join("; ");
const sameFindings = (a: readonly LeanFinding[], b: readonly LeanFinding[]): boolean =>
  a.length === b.length && a.every((x, i) => x.every((value, k) => value === b[i]?.[k]));
/** 証明書の検査方法を、利用者に向けた文にします。 The certificate method, as a sentence for the user. */
const describeMethod = (method: string): string =>
  method === "kernel"
    ? "checked by the Lean kernel (decide +kernel)"
    : "checked with native_decide (trusts the Lean compiler)";

/**
 * このパッケージのpackage.jsonにある版です。CDKのレポートに表示する版を、公開する版と一致させます。
 * The version in this package's package.json, so that the CDK report shows the published version.
 */
const PACKAGE_VERSION = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
  }
).version;
/**
 * 合成済みCloudFormationを検査し、CDK標準のValidation Reportを返します。
 */
export class ProofGateValidator implements IPolicyValidationPlugin {
  /** プラグイン名、ルールID、バージョンはCDKレポートに表示されます。 */
  public readonly name = "ProofGate";
  public readonly ruleIds = ["PG-IAM-003", RULE_ID, RULE_ID_POLICY_WRITE, RULE_ID_EXPOSURE];
  public readonly version = PACKAGE_VERSION;
  private readonly leanDirectory: string;
  // undefinedは未実行、nullは成功、文字列は失敗診断を表します。同じsynth中の再ビルドを避けます。
  private leanBuildError: string | null | undefined;

  /**
   * コンストラクター
   * @param props
   */
  public constructor(private readonly props: ProofGateValidatorProps) {
    this.leanDirectory =
      props.leanDirectory ?? resolve(dirname(fileURLToPath(import.meta.url)), "../lean");
  }

  /**
   * 検証メソッド
   * @param context
   * @returns
   */
  public validate(context: IPolicyValidationContext): PolicyValidationPluginReport {
    const violations: PolicyViolationBeta1[] = [];
    // 検査を通ったテンプレートごとの、証明書の検査方法です（レポートに載せます）。
    // How each checked template's certificate was checked (shown in the report).
    const methods: string[] = [];
    // 保護対象が空だと証明が自明に成立するため、テンプレートを読む前に設定を拒否します。
    if (
      !Array.isArray(this.props.protectedBucketArns) ||
      this.props.protectedBucketArns.length === 0 ||
      this.props.protectedBucketArns.some(
        (arn) => typeof arn !== "string" || arn.trim().length === 0,
      )
    ) {
      const templatePath = context.templatePaths[0] ?? "proofgate.config.json";
      violations.push({
        ruleName: "PG-IAM-003",
        description:
          "ProofGate requires at least one non-empty protected S3 bucket ARN; refusing a vacuous proof.",
        fix: "Configure protectedBucketArns with every S3 bucket that must be protected.",
        violatingResources: [
          {
            resourceLogicalId: "ProofGateConfiguration",
            templatePath,
            locations: ["ProofGateConfig.protectedBucketArns"],
          },
        ],
      });
      return { success: false, violations };
    }

    for (const templatePath of context.templatePaths) {
      let template: unknown;
      // CDK assemblyが壊れている場合も例外で終了せず、PG-IAM-003として報告します。
      try {
        template = JSON.parse(readFileSync(templatePath, "utf8")) as unknown;
      } catch (error) {
        violations.push({
          ruleName: "PG-IAM-003",
          description: `CloudFormation template could not be read or parsed: ${error instanceof Error ? error.message : String(error)}`,
          fix: "Regenerate the CDK assembly and rerun ProofGate.",
          violatingResources: [
            { resourceLogicalId: "ProofGateTemplate", templatePath, locations: ["$"] },
          ],
        });
        continue;
      }
      const extraction = extractStack(template);
      // 未対応構文は安全扱いせず、元のJSON pathをCDKレポートへ残します。
      for (const finding of extraction.unsupported) {
        // 「Action and Resource must be literal...」には、どちらが、どの関数が読めないかを足します（ヒントの後ろ。判定は変えません）。
        // For "Action and Resource must be literal...", say which one and which function is not read (after the hint).
        const detail = finding.reason.includes("must be literal strings")
          ? unreadableDetail(template, finding.sourcePath)
          : undefined;
        violations.push({
          ruleName: "PG-IAM-003",
          description: withHint(
            `Unsupported IAM syntax: ${finding.reason}`,
            finding.reason,
            detail,
          ),
          fix: withHint(
            "Replace the unsupported IAM construct with literal Action/Resource values, or extend ProofGate before deployment.",
            finding.reason,
            detail,
          ),
          violatingResources: [
            {
              resourceLogicalId: logicalIdFromPath(finding.sourcePath),
              templatePath,
              locations: [finding.sourcePath],
            },
          ],
        });
      }
      if (!extraction.model) continue;
      // IAMリソースのないテンプレートは、検査するプリンシパルがないため、評価もLeanも実行せず、何も報告しません。
      // 中身が空の証明を「証明済み」として扱わないためです（spec proofgate-brushup, 要件3）。
      // No IAM resource: there is no principal to check, so neither the evaluator nor Lean runs and nothing is reported.
      // ただし、公開された主体の設定（公開されたバケットポリシーのStatementなど）があるモデルは、ロールがなくても検査します
      // （spec proofgate-coverage-expansion, Step 4）。
      // A model with a public exposure (for example a public bucket policy statement) is checked even without a role.
      if (extraction.model.roles.length === 0 && (extraction.model.exposures ?? []).length === 0)
        continue;

      // 渡せて保護バケットに届くロールが、起動アクションの表にないサービスを信頼しているときは、PG-IAM-003にします（design 5.4）。
      // A passable, bucket-reaching role that trusts a service not in the launch table is reported as PG-IAM-003.
      for (const finding of unknownTrustFindings(extraction.model, this.props)) {
        violations.push({
          ruleName: "PG-IAM-003",
          description: `Unsupported IAM syntax: ${finding.reason}`,
          fix: "Check whether this service can run code with the role, remove iam:PassRole for the role, or prevent the role from accessing the protected bucket.",
          violatingResources: [
            {
              resourceLogicalId: logicalIdFromPath(finding.sourcePath),
              templatePath,
              locations: [finding.sourcePath],
            },
          ],
        });
      }
      // ロールを特定できないリソースを、主体が変更できるときは、PG-IAM-003にします（spec proofgate-implicit-role-paths, 設計6）。
      // A resource whose role cannot be identified, and that a principal can change, is reported as PG-IAM-003.
      for (const finding of unknownRoleFindings(extraction.model, this.props)) {
        violations.push({
          ruleName: "PG-IAM-003",
          description: `Unsupported IAM syntax: ${finding.reason}`,
          fix: "Give the resource a role of the same template (Fn::GetAtt of its Arn), or remove the permission to change it from every principal.",
          violatingResources: [
            {
              resourceLogicalId: logicalIdFromPath(finding.sourcePath),
              templatePath,
              locations: [finding.sourcePath],
            },
          ],
        });
      }
      const findings = evaluate(extraction.model, this.props);
      let leanSource: string;
      try {
        leanSource = generateLean(extraction.model, this.props);
      } catch (error) {
        // Leanのモデルに書けない入力は、安全扱いにせずPG-IAM-003にします。
        // An input that cannot be written as a Lean model is rejected, never assumed safe.
        violations.push({
          ruleName: "PG-IAM-003",
          description: `ProofGate cannot write the Lean model: ${error instanceof Error ? error.message : String(error)}`,
          fix: "Remove the unusual string from the template, or report the case to ProofGate maintainers.",
          violatingResources: [
            { resourceLogicalId: "ProofGateModel", templatePath, locations: ["Resources"] },
          ],
        });
        continue;
      }
      // カーネルでの検査が時間内に終わらないときは、そのプロセスを止め、`native_decide`のモジュールで検査し直します（方法は出力に出ます）。
      // 検査し直しも時間内に終わらなければ、安全とも危険とも言わず、PG-IAM-003にします。
      // If the kernel check does not finish in time, the process is stopped and the module is checked again with
      // `native_decide` (the method is in the output). If that does not finish either, the stack is PG-IAM-003.
      const kernelSeconds = this.props.leanKernelTimeoutSeconds ?? DEFAULT_KERNEL_TIMEOUT_SECONDS;
      const nativeSeconds = this.props.leanNativeTimeoutSeconds ?? DEFAULT_NATIVE_TIMEOUT_SECONDS;
      const startsNative = leanSource.includes("PROOFGATE_METHOD native_decide");
      let leanResult = this.runLean(leanSource, startsNative ? nativeSeconds : kernelSeconds);
      let fellBack: string | undefined;
      if (leanResult.status === "timeout" && !startsNative) {
        fellBack = `the kernel check exceeded ${String(kernelSeconds)} s`;
        leanResult = this.runLean(
          generateLean(extraction.model, this.props, { native: true }),
          nativeSeconds,
        );
      }
      if (leanResult.status === "timeout") {
        violations.push({
          ruleName: "PG-IAM-003",
          description: `Lean verification did not finish within ${String(leanResult.seconds)} seconds${fellBack === undefined ? "" : ` (${fellBack}, and the re-check with native_decide did not finish either)`}; validation fails closed.`,
          fix: "Split the stack into smaller stacks, reduce the number of roles that can pass each other, or report the template to ProofGate maintainers.",
          violatingResources: [
            { resourceLogicalId: "ProofGateModel", templatePath, locations: ["Resources"] },
          ],
        });
        continue;
      }
      // ツールチェーン障害は、危険なモデルをLeanが正しく拒否した結果とは別に扱います。
      if (leanResult.status === "error") {
        violations.push({
          ruleName: "PG-IAM-003",
          description: `Lean verification failed to execute: ${leanResult.diagnostic}`,
          fix: "Install elan and the Lean toolchain pinned by the packaged lean/lean-toolchain file.",
          violatingResources: [
            { resourceLogicalId: "ProofGateModel", templatePath, locations: ["Resources"] },
          ],
        });
        continue;
      }
      // TypeScriptとLeanが不一致なら、どちらか一方を信用せずFail Closedにします。両方の一覧を診断に載せます。
      // Any difference between TypeScript and Lean fails closed, and the diagnostic names both lists.
      const expected = leanExpectedFindings(extraction.model, this.props);
      const sameList = sameFindings(expected, leanResult.findings);
      if (
        leanResult.status === "unconfirmed" ||
        !sameList ||
        leanResult.safe !== (findings.length === 0)
      ) {
        const lists = `TypeScript: ${formatFindings(expected)}. Lean: ${formatFindings(leanResult.findings)}.`;
        violations.push({
          ruleName: "PG-IAM-003",
          description:
            sameList && leanResult.status === "unconfirmed"
              ? `The Lean check did not complete although both lists are equal; validation fails closed. ${lists} ${leanResult.diagnostic}`
              : `TypeScript and Lean validation results disagree; validation fails closed. ${lists}${leanResult.status === "unconfirmed" ? ` ${leanResult.diagnostic}` : ""}`,
          fix: "Report the model and generated Lean module to ProofGate maintainers.",
          violatingResources: [
            { resourceLogicalId: "ProofGateModel", templatePath, locations: ["Resources"] },
          ],
        });
        continue;
      }
      const note = fellBack === undefined ? "" : ` (${fellBack})`;
      methods.push(`${basename(templatePath)}: ${leanResult.method}${note}`);
      process.stderr.write(
        `ProofGate: Lean certificate for ${basename(templatePath)} ${describeMethod(leanResult.method)}${note}\n`,
      );
      for (const finding of findings) {
        violations.push({
          ruleName: finding.ruleId,
          description: finding.explanation,
          fix:
            finding.ruleId === "PG-IAM-006" &&
            finding.targetRoleLogicalId === finding.principalLogicalId
              ? `Remove the statement of ${finding.principalLogicalId} that has Principal "*" (everyone) and reaches the protected bucket, restrict its Principal to the accounts or roles that need it, or do not list the bucket in protectedBucketArns if it is meant to be public.`
              : finding.ruleId === "PG-IAM-006"
                ? `Remove the guest (unauthenticated) role ${finding.targetRoleLogicalId} from the identity pool, deny guest identities (AllowUnauthenticatedIdentities: false), prevent ${finding.targetRoleLogicalId} from accessing the protected bucket, or list ${finding.targetRoleLogicalId} in allowedPassRoleTargets if the team accepts that anyone can read it.`
                : finding.ruleId === "PG-IAM-005"
                  ? `Remove the permission to write IAM (iam:PutRolePolicy, iam:AttachRolePolicy, iam:UpdateAssumeRolePolicy, iam:CreateRole) from ${finding.principalLogicalId}, scope its Resource to roles that cannot reach the protected bucket, or list ${finding.principalLogicalId} in allowedPolicyWriters if it writes IAM on purpose.`
                  : finding.resourceLogicalId === undefined
                    ? `Remove iam:PassRole or the launch action from ${finding.principalLogicalId}, remove the service from the trust policy of ${finding.targetRoleLogicalId}, or prevent that role from accessing the protected bucket.`
                    : `Remove the permission to change ${finding.resourceLogicalId} from ${finding.principalLogicalId}, scope it to resources whose role cannot reach the protected bucket, prevent ${finding.targetRoleLogicalId} from accessing the protected bucket, or list ${finding.targetRoleLogicalId} in allowedPassRoleTargets if the team accepts it.`,
          violatingResources: [
            {
              resourceLogicalId: finding.principalLogicalId,
              templatePath,
              locations: [...finding.sourcePaths],
            },
          ],
        });
      }
    }
    return {
      success: violations.length === 0,
      violations,
      ...(methods.length === 0
        ? {}
        : { metadata: { "proofgate.lean.method": methods.join("; ") } }),
    };
  }

  /**
   * 一時ファイルとして生成コードを検査し、終了時には成功・失敗にかかわらず削除します。
   */
  private runLean(source: string, timeoutSeconds: number): LeanResult {
    const buildError = this.prepareLean();
    if (buildError !== null) return { status: "error", diagnostic: buildError };
    const environment = this.leanEnvironment();
    if (typeof environment === "string") return { status: "error", diagnostic: environment };

    const directory = mkdtempSync(join(tmpdir(), "proofgate-"));
    const generated = join(directory, "Generated.lean");
    writeFileSync(generated, source, "utf8");
    try {
      // `lake env lean`ではなく、Lakeの環境を読んで`lean`を直接起動します。時間切れで止めるとき、`lake`だけを止めると、
      // 子の`lean`が残って走り続けるためです。
      // Lake's environment is read once and `lean` is started directly: stopping only `lake` on a time-out would leave its
      // child `lean` running.
      const start = () =>
        spawnSync(environment.lean, [generated], {
          cwd: this.leanDirectory,
          encoding: "utf8",
          env: { ...process.env, ...environment.variables },
          timeout: timeoutSeconds * 1000,
          killSignal: "SIGKILL",
          maxBuffer: 64 * 1024 * 1024,
        });
      let result = start();
      let output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
      // 異なるLeanバージョンの成果物が残っている場合だけ、安全に生成キャッシュを作り直します。
      if (result.status !== 0 && output.includes("incompatible header")) {
        const rebuildError = this.rebuildLean();
        if (rebuildError !== null) return { status: "error", diagnostic: rebuildError };
        result = start();
        output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
      }
      if ((result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") {
        return { status: "timeout", seconds: timeoutSeconds };
      }
      // 生成コードの明示的なマーカーがある場合だけ、判定として扱います。マーカーがなければ、Leanが動かなかったものです。
      // Only the explicit markers count as a decision; without them Lean did not run.
      const safeMarker = output.includes("PROOFGATE_SAFE");
      const unsafeMarker = output.includes("PROOFGATE_UNSAFE");
      if (safeMarker !== unsafeMarker) {
        const found: LeanFinding[] = [...output.matchAll(FINDING_LINE)].map(
          (m) => [m[1] ?? "", m[2] ?? "", m[3] ?? ""] as const,
        );
        const method = METHOD_LINE.exec(output)?.[1];
        if (result.status === 0 && method !== undefined) {
          return { status: "checked", safe: safeMarker, method, findings: found };
        }
        if (result.status !== 0) {
          const diagnostic = output
            .split("\n")
            .filter((line) => /error/i.test(line))
            .slice(0, 2)
            .join(" ")
            .slice(0, 300);
          return { status: "unconfirmed", safe: safeMarker, findings: found, diagnostic };
        }
      }
      const diagnostic =
        result.error?.message ??
        (output.trim().split("\n").slice(-4).join(" ") ||
          `Lean exited with status ${String(result.status)}`);
      return { status: "error", diagnostic: diagnostic.slice(0, 500) };
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  // undefinedは未取得、文字列は失敗の診断、オブジェクトは成功を表します。
  private leanEnvironmentCache:
    | { readonly lean: string; readonly variables: Record<string, string> }
    | string
    | undefined;

  /** `lake env printenv`から、`lean`の場所と、Leanが使う環境変数を読みます。 Reads the path of `lean` and its variables from Lake. */
  private leanEnvironment():
    | { readonly lean: string; readonly variables: Record<string, string> }
    | string {
    if (this.leanEnvironmentCache !== undefined) return this.leanEnvironmentCache;
    const result = spawnSync("lake", ["env", "printenv"], {
      cwd: this.leanDirectory,
      encoding: "utf8",
    });
    const variables: Record<string, string> = {};
    for (const line of (result.stdout ?? "").split("\n")) {
      const at = line.indexOf("=");
      if (at > 0) variables[line.slice(0, at)] = line.slice(at + 1);
    }
    const lean = variables.LEAN;
    this.leanEnvironmentCache =
      result.status === 0 && lean !== undefined && lean.length > 0
        ? { lean, variables }
        : `lake env printenv did not give the path of lean (status ${String(result.status)})`;
    return this.leanEnvironmentCache;
  }

  /**
   * 同梱したLeanソースを固定ツールチェーンでビルドします。`ProofGate`だけをビルドします（`ProofGateChecks`は仕様の検査で、
   * 実行には要らないため、初回のビルドを短くします）。
   * 古い`.olean`が残っていてもLakeが再生成するため、Lean更新後のヘッダー不一致を防げます。
   */
  private prepareLean(): string | null {
    if (this.leanBuildError !== undefined) return this.leanBuildError;

    let result = spawnSync("lake", ["build", "ProofGate"], {
      cwd: this.leanDirectory,
      encoding: "utf8",
    });
    let output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    if (result.status !== 0 && output.includes("incompatible header")) {
      rmSync(join(this.leanDirectory, ".lake", "build"), { recursive: true, force: true });
      result = spawnSync("lake", ["build", "ProofGate"], {
        cwd: this.leanDirectory,
        encoding: "utf8",
      });
      output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    }
    if (result.status === 0) {
      this.leanBuildError = null;
      return null;
    }

    const diagnostic =
      result.error?.message ??
      (output.trim().split("\n").slice(-4).join(" ") ||
        `Lake exited with status ${String(result.status)}`);
    this.leanBuildError = `Lean project build failed: ${diagnostic.slice(0, 500)}`;
    return this.leanBuildError;
  }

  /** Leanのバージョン不一致時だけ生成物を捨て、同梱ソースから作り直します。 */
  private rebuildLean(): string | null {
    rmSync(join(this.leanDirectory, ".lake", "build"), { recursive: true, force: true });
    this.leanBuildError = undefined;
    return this.prepareLean();
  }
}

/**
 * `Resources.<LogicalId>...`というJSON pathから、CDKレポート用のLogical IDを復元します。
 */
function logicalIdFromPath(path: string): string {
  const match = /^Resources\.([^.]+)/.exec(path);
  return match?.[1] ?? "ProofGateModel";
}
