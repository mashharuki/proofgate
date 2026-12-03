# 証明

English follows each Japanese section.

## 何を証明しているか

`PG-IAM-004`の1つ目の形（`iam:PassRole`と起動アクションの経路）では、Leanが、IAMモデル（ロール、Statement、信頼するサービス、保護バケット）から指摘の一覧を自分で計算します。その計算が正しいことを、すべてのモデルについて証明しています。1.2.1までは、TypeScriptが4つの真偽値を計算し、Leanは論理積を取るだけでした。

English: for the first shape of `PG-IAM-004` (a path through `iam:PassRole` and a launch action), Lean computes the list of findings itself, from the IAM model (roles, statements, trusted services, protected buckets), and the correctness of that computation is proved for every model. Up to 1.2.1, TypeScript computed four Booleans and Lean took their conjunction.

証明は3つの層に分かれます。

1. **規則（`ProofGate/Spec.lean`）。** `EscalatesTo`は、AWSへのリクエストの文字列で書いた規則です。「具体的なロールのARNがあって、`iam:PassRole`がそのARNに許可される。具体的なオブジェクトのARNがあって、対象ロールにそれが許可される」のように、存在する文字列を挙げて書きます。パターン同士の交差は規則に現れません。
2. **実装（`ProofGate/Eval.lean`）。** `findings`は、パターンの照合（`globMatch`）と交差（`intersect`）で指摘の一覧を計算します。主定理`findings_iff`が、`findings`の結果と`EscalatesTo`が一致することを、すべてのモデルについて証明します。橋渡しは、2つのパターンに共通の文字列があることと`intersect`が一致する定理`intersect_iff`（`ProofGate/Glob.lean`）です。
3. **スタックごとの証明書。** `generateLean`が、テンプレートのモデルを`generatedModel`として書き、`findings generatedModel`がTypeScriptの一覧と等しいことを、定理としてLeanのカーネルに検査させます。安全なら、`EscalatesTo`がどのロールの組にも成り立たない（`generatedStackIsSafe`）ことが示されます。危険なら、指摘の一覧が等しいこと（`generatedFindings`）と、最初の指摘について規則が成り立つこと（`generatedStackIsUnsafe`）が示されます。

English: the proof has three layers. (1) The rule, `EscalatesTo` in `ProofGate/Spec.lean`, is written over AWS request strings: it says that a concrete role ARN exists such that `iam:PassRole` is allowed on it, and a concrete object ARN exists such that the target role is allowed to read it. No pattern intersection appears in the rule. (2) The implementation, `findings` in `ProofGate/Eval.lean`, computes the list with pattern matching (`globMatch`) and intersection (`intersect`). The main theorem `findings_iff` proves, for every model, that the result equals `EscalatesTo`; the bridge is `intersect_iff` (`ProofGate/Glob.lean`): two patterns have a string in common if and only if `intersect` says so. (3) The per-stack certificate: `generateLean` writes the template's model as `generatedModel` and has Lean's kernel check, as a theorem, that `findings generatedModel` equals the TypeScript list. A safe stack gets `generatedStackIsSafe` (`EscalatesTo` holds for no pair of roles). An unsafe stack gets `generatedFindings` (the lists are equal) and `generatedStackIsUnsafe` (the rule holds for the first finding).

## 定理（すべてのモデルについて）

| 定理                                  | 内容                                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `globMatch_iff`                       | 照合関数が、宣言的な意味`Matches`と一致する                                                                                                           |
| `intersect_iff`                       | 交差関数が、「共通の文字列がある」と一致する（`*`と`?`はコロンも表し、ARNのパーティション、リージョン、アカウントはコロンを含まない文字列として読む） |
| `findings_iff`                        | `(P, T, b)`が`findings`にあることと、ロールPとT、バケットbについて`EscalatesTo`が成り立つことが同値。仮定は要らない                                   |
| `findings_iff_wf`                     | `WellFormed`（Logical IDが重複しない）の下での同じ主張。ロールの値そのものについて述べる                                                              |
| `safe_iff`                            | `findings m = []`と、どの主体、対象、バケットにも`EscalatesTo`が成り立たないことが同値                                                                |
| `findings_mono`                       | Statementを足す、またはロールを足しても、指摘は減らない（Denyを無視する、などの過剰検出の側の選択の根拠）                                             |
| `findings_exempt`                     | `allowedPassRoleTargets`に足すと、対象がそのロールの指摘だけが除かれる                                                                                |
| `mem_entriesFor`、`mem_launchEntries` | サービス名で引く索引が、表全体を走査した結果と同じ項目を返す                                                                                          |

English: `globMatch_iff` (the matcher decides `Matches`); `intersect_iff` (`intersect` decides "there is a common string"; `*` and `?` may stand for a colon, and the partition, region, and account of an ARN are runs without a colon); `findings_iff` (`(P, T, b)` is in `findings` exactly when `EscalatesTo` holds for the roles and the bucket; no hypothesis); `findings_iff_wf` (the same under `WellFormed`, unique logical IDs, stated about the role values); `safe_iff` (`findings m = []` exactly when `EscalatesTo` holds for no principal, target, and bucket); `findings_mono` (adding a statement or a role never removes a finding; the basis of the over-approximating choices such as ignoring Deny); `findings_exempt` (adding a role to `allowedPassRoleTargets` removes exactly the findings that target it); `mem_entriesFor` and `mem_launchEntries` (the lookup by service prefix returns the same entries as a scan of the whole table).

`ProofGate/Glob.lean`、`ProofGate/Eval.lean`、`ProofGateChecks/`の定理は、すべて、Leanの標準の公理（`propext`、`Quot.sound`、`Classical.choice`）だけを使います。テスト（`tests/lean-core.test.ts`）が、定理ごとに`#print axioms`を実行して確かめます。`sorry`とプロジェクト独自の`axiom`はありません（CIが検査します）。Lean 4.31.0の標準ライブラリだけを使い、Mathlibは使いません。

English: all theorems of `Glob.lean`, `Eval.lean`, and `ProofGateChecks/` use only Lean's standard axioms (`propext`, `Quot.sound`, `Classical.choice`). `tests/lean-core.test.ts` runs `#print axioms` on every theorem. There is no `sorry` and no project `axiom` (CI checks). Only the Lean 4.31.0 core library is used, not Mathlib.

## スタックごとの証明書

生成されるモジュールの形です（短くしてあります）。

```lean
def generatedModel : Model := ⟨[ Role.plain "DeveloperRole" "developerrole" (some "dev-role") ["ec2.amazonaws.com"] [ … ], … ], ["arn:aws:s3:::protected"], []⟩
def generatedExpected : List (String × String × String) := [("DeveloperRole", "DataRole", "arn:aws:s3:::protected")]

theorem generatedModelWellFormed : WellFormed generatedModel := by
  decide +kernel
theorem generatedFindings : findings generatedModel = generatedExpected := by
  decide +kernel
theorem generatedStackIsUnsafe : ∃ P ∈ generatedModel.roles, ∃ T ∈ generatedModel.roles, ∃ b ∈ generatedModel.buckets,
    EscalatesTo generatedModel P T b := …
```

- 検査は`decide +kernel`です。Leanのカーネルが評価するので、Leanのコンパイラと実行時システムは信頼の対象に入りません。
- **例外（`native_decide`）。** 次の3つの場合は、そのモジュールの`generatedFindings`だけ`native_decide`にします。同じ定理で、評価の仕方だけが違います。(1) アクションのパターンの、サービス名の部分（最初の`:`より前）にワイルドカードがある場合（例: `lambda*:create*`）は、起動アクションの表（879項目）を全件走査します。カーネルでは遅いため（`*`で13分以上を測りました。`*`だけのアクションは全件を返す専用の経路があり、4秒です）、そのモジュールの`generatedFindings`だけ`native_decide`にします。この場合は、Leanのコンパイラと実行時システムが信頼の対象に入ります。プラグインは、証明書ごとの方法を、端末（標準エラー）とCDKのレポート（`metadata`の`proofgate.lean.method`）に出します。
- プラグインは、`#eval`が出すマーカー（`PROOFGATE_SAFE`、`PROOFGATE_UNSAFE`、`PROOFGATE_METHOD`、`PROOFGATE_FINDING`）と、Leanの終了コードを読みます。終了コードが0で、マーカーがそろい、Leanの一覧がTypeScriptの一覧と同じときだけ、結果を受け入れます。定理が成り立たなければ（一覧が違う、またはカーネルの検査が終わらない）、両方の一覧を診断に載せて`PG-IAM-003`にします。マーカーがなければ、Leanが動かなかったものとして`PG-IAM-003`にします。

(2) 渡せる組（主体が対象ロールを`iam:PassRole`で渡せる。主体と対象が同じでなく、対象が`allowedPassRoleTargets`にない）が24組を超えるとき。測定では、渡せる組が20で約14秒、25で約28秒、40で約189秒、50で900秒でも終わりませんでした（渡せる組がなければ、ロール100個でも30秒）。(3) カーネルでの検査が60秒で終わらなかったとき。プロセスを止めて、`native_decide`のモジュールで検査し直します（出力に「the kernel check exceeded 60 s」と出ます）。`native_decide`の検査も300秒で終わらなければ、安全とも危険とも言わず`PG-IAM-003`にします。時間切れで止めるため、プラグインはLakeの環境を読んで`lean`を直接起動します。

English: the module has the form above (shortened). The check is `decide +kernel`, so Lean's compiler and runtime are not in the trusted base. **Exceptions (`native_decide`):** in three cases only `generatedFindings` of the module uses `native_decide`, the same theorem evaluated another way: (2) more than 24 passable pairs (a principal can pass a target role with `iam:PassRole`, the two are different, and the target is not in `allowedPassRoleTargets`); the kernel took about 14 s for 20 pairs, 28 s for 25, 189 s for 40, and did not finish in 900 s for 50 (with no passable pair, 100 roles take 30 s); (3) the kernel check did not finish in 60 s: the process is stopped and the module is checked again with `native_decide`, and the output says that the kernel check exceeded 60 s. If the `native_decide` check does not finish in 300 s either, the stack is `PG-IAM-003`, neither safe nor unsafe. To be able to stop the compiler, the plugin reads Lake's environment and starts `lean` directly. (1) an action pattern with a wildcard in its service part (before the first `:`, for example `lambda*:create*`) makes Lean scan the whole launch table (879 entries), which is slow under the kernel (more than 13 minutes were measured for `*`; the action `*` alone has its own path that returns the whole table, and takes 4 seconds). For such a module, only `generatedFindings` uses `native_decide`, and the Lean compiler and runtime are then trusted. The plugin states the method of each certificate in the terminal (standard error) and in the CDK report (`metadata`, key `proofgate.lean.method`). The plugin reads the markers printed by `#eval` and Lean's exit code, and accepts a result only if the exit code is 0, the markers are present, and Lean's list equals the TypeScript list. A theorem that does not hold (different lists, or a kernel check that does not finish) is `PG-IAM-003` with both lists in the diagnostic; no marker means that Lean did not run, which is also `PG-IAM-003`.

## 定理が偽になる例（定理に歯があること）

`ProofGateChecks/Legacy.lean`は、以前の実装をLeanに写して、規則が成り立つのに以前の判定が「なし」と言うモデルを示します。

- `legacy_s3_unsound`（1.0より前の欠陥D1）: 以前のS3の判定は、Resourceのパターンを文字列`<バケット>/*`そのものと照合していたため、`bucket/reports/*`のようなプレフィックスへの許可を見逃した。
- `legacy_passrole_unsound`（1.2.0までの欠陥F1）: 以前のPassRoleの判定は、Resourceに文字列`:role/`を要求していたため、`arn:aws:iam::123456789012:*`、`arn:aws:iam::*:role*`、`arn:*`を見逃した。IAMの観測（P10、P11、P14）では、これらはロールのARNに一致する。1.2.1で修正した。

English: `ProofGateChecks/Legacy.lean` writes the earlier checks in Lean and exhibits models in which the rule holds but the earlier check says no. `legacy_s3_unsound` (defect D1, before 1.0): the old S3 check matched the Resource pattern against the literal string `<bucket>/*`, so it missed a grant on a prefix such as `bucket/reports/*`. `legacy_passrole_unsound` (defect F1, up to 1.2.0): the old PassRole check required the substring `:role/` in the Resource, so it missed `arn:aws:iam::123456789012:*`, `arn:aws:iam::*:role*`, and `arn:*`, which the real IAM engine matches against a role ARN (observations P10, P11, P14). F1 was found while writing the rule over strings and fixed in 1.2.1.

## 規則そのものの検査

証明は、`findings`が`EscalatesTo`を正しく計算することを示します。`EscalatesTo`が、意図した規則であることは、別の層で調べます。

- **証人（`ProofGateChecks/Witness.lean`）。** 既知の危険な配置（RS-03、デモのスタック、F1の3つのResource）で、具体的な文字列（ロールのARN、オブジェクトのキー）を挙げて、`EscalatesTo`を直接示します。`findings`は使いません。既知の安全な配置（修正後のデモ、別のロールへのPassRole、別のバケットだけを読むロール、バケットのARNだけへの許可、`?`が1文字だけに一致する場合）では、`safe_iff`とカーネルの評価で、`EscalatesTo`がどこにも成り立たないことを示します。
- **IAMエンジンの観測（`ProofGateChecks/Observations.lean`）。** `iam:SimulateCustomPolicy`で観測した58件（2026-11-21）と、PassRoleの13行（`RoleIdent`に対して）を、Leanの定理にしました。`scripts/lean-observations.mjs`がJSONから書き出し、テストが一致を確かめます。パターンと値を小文字にして読むため、AWSが大文字小文字を区別する4行（`P07`、`R05`、`R06`、`R17`）では、AWSと逆の答えになります。PassRoleの行では、さらに`P09`（合成時にはロールのアカウントが分からないので、リテラルのアカウントはどのアカウントにも一致するものとして読む）と`P12`（裸のロール名を数える）が逆の答えになります。どれも、指摘を増やす側（過剰検出）の決定で、名前に`_deviation`が付き、理由が書かれています。

English: the proofs show that `findings` computes `EscalatesTo` correctly. A separate layer checks that `EscalatesTo` is the rule we meant. Witnesses (`ProofGateChecks/Witness.lean`): for known unsafe layouts (RS-03, the demo stack, the three F1 Resources) `EscalatesTo` is proved directly from concrete strings (a role ARN, an object key), without `findings`; for known safe layouts (the fixed demo stack, a PassRole on another role, a role that reads another bucket only, a grant on the bucket ARN alone, and a `?` that matches one character only) `safe_iff` and kernel evaluation show that `EscalatesTo` holds nowhere. Observations (`ProofGateChecks/Observations.lean`): the 58 decisions of the real IAM engine (`iam:SimulateCustomPolicy`, 2026-11-21) and 13 PassRole rows (against `RoleIdent`) are Lean theorems, written from the JSON by `scripts/lean-observations.mjs`; a test checks that the file is the script's output. Because patterns and values are read in lowercase, the four rows where AWS is case-sensitive (`P07`, `R05`, `R06`, `R17`) get the opposite answer; among the PassRole rows, `P09` (the account of a role is unknown at synthesis, so a literal account counts for every account) and `P12` (a bare role name counts) also differ. All are decisions on the over-approximating side; their names end in `_deviation` and the reason is in the comment. The observations cover the rows that were taken, not every input.

## 信頼するもの（1.2.1まで、1.3.0以降）

| 項目                                                                      | 1.2.1まで               | 1.3.0以降                                                                             |
| ------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------- |
| パターンの照合と交差（ActionとResource）                                  | TypeScript（信頼）      | Lean（`globMatch_iff`、`intersect_iff`で証明）                                        |
| PassRoleのResourceがロールを表すか                                        | TypeScript              | Lean（`passB`、`RoleIdent`に対して証明）                                              |
| S3のアクセス（オブジェクト、バケット）                                    | TypeScript              | Lean（`reachesB`、`Reaches`に対して証明）                                             |
| 起動アクションの表の引き方、信頼するサービスとの突き合わせ                | TypeScript              | Lean（`launchB`、索引の補題）                                                         |
| 除外（`allowedPassRoleTargets`）、主体と対象が同じでないこと              | TypeScript              | Lean                                                                                  |
| 表のデータ（879個の起動アクション、44個のオブジェクトのアクション）       | TypeScript              | AWS Service Referenceから生成し、同じ元からLeanのデータも生成（一致を検査するテスト） |
| 小文字化、地域付きサービスの読み替え、バケットARNの正規化                 | TypeScript              | TypeScript（信頼。`ProofGate/Spec.lean`の冒頭に列挙）                                 |
| Extractor、値リゾルバ、`generateLean`がモデルを書くこと                   | TypeScript              | TypeScript（信頼）                                                                    |
| `iam:PassRole`の要らない経路、IAMを書き換える経路（`PG-IAM-005`）の真偽値 | TypeScript              | TypeScript（変更なし。Leanは論理積を取る）                                            |
| Leanのコンパイラと実行時システム                                          | 信頼（`native_decide`） | 信頼しない（カーネル）。サービス名にワイルドカードのあるモジュールだけ信頼            |
| Leanのカーネル、固定したツールチェーン                                    | 信頼                    | 信頼                                                                                  |
| 規則`EscalatesTo`がIAMの意味を表すこと                                    | 暗黙                    | 仮定。58件の観測で確かめた範囲だけ                                                    |

English: the same table in English. Pattern matching and intersection, whether a PassRole Resource denotes the role, S3 access, the launch-table lookup and the match with trusted services, and the exemption and P ≠ T checks moved from TypeScript to Lean, each with a proved correspondence to the rule. The table data is still generated from the AWS Service Reference, and a test checks that the TypeScript tables and the Lean tables are equal. Lowercasing, the regional service-principal reading, and the normalization of bucket ARNs stay in TypeScript (trusted, listed at the top of `ProofGate/Spec.lean`), as do the extractor, the value resolver, and the writing of the model by `generateLean`. The Booleans of the two other shapes (paths without `iam:PassRole`, and `PG-IAM-005`) are still computed by TypeScript, and Lean takes their conjunction. Lean's compiler and runtime left the trusted base, except for a module with a wildcard in a service prefix. Lean's kernel and the pinned toolchain stay trusted. That `EscalatesTo` expresses IAM's behavior was implicit; it is now an explicit assumption, supported by 58 observations for the rows taken.

## 前提

- ロールの`Path`は`/`だけです。Extractorが、それ以外を`PG-IAM-003`で拒否します。`RoleIdent`は、ロールのARNを`role/`と名前で書くため、この前提に頼ります。テスト（`tests/lean-core.test.ts`）が、Extractorがこの前提を保つことを検査します。
- ポリシーの文字列にU+0000を含むテンプレートは、Extractorが拒否します。名前のないロールの、合成時には分からない名前を、U+0000を含む文字列として表すためです。
- CloudFormationのLogical IDは一意です。主定理`findings_iff`はこれを仮定せず、`findings_iff_wf`と各証明書は`WellFormed`（`decide`で検査）を使います。

English: premises. A role's `Path` is `/` only (the extractor rejects others with `PG-IAM-003`); `RoleIdent` writes a role ARN as `role/` plus the name and relies on this, and a test checks that the extractor keeps it. The extractor rejects a template whose policy strings contain U+0000, which the model uses to stand for the unknown name of an unnamed role. Logical IDs are unique: the main theorem `findings_iff` does not assume it, and `findings_iff_wf` and every certificate use `WellFormed`, checked by `decide`.

## 証明していないこと

- ExtractorとGeneratorが正しいこと、AWSのIAMとCloudFormationの意味。Leanの定理は、生成した有限モデルの性質です。
- Denyの評価、SCP、Permissions Boundary、Condition、推移的なロールの引き受けなど（`docs/ASSUMPTIONS.md`）。
- 規則が、実際のIAMの全入力で正しいこと。観測した58件と、既知の配置への証人で確かめた範囲だけです。

English: not proved: that the extractor and the generator are correct, or the semantics of AWS IAM and CloudFormation (the Lean theorems are properties of the generated finite model); the evaluation of Deny, SCPs, permissions boundaries, conditions, and transitive role assumption (`docs/ASSUMPTIONS.md`); and that the rule is correct on all inputs of the real IAM (only the 58 observations and the witnesses are checked).

## PassRoleの要らない経路（`ImplicitPath`）

`iam:PassRole`の要らない経路には、別の構造`ImplicitPath`を使います。持つ真偽値は、`canChange`、`runsAsTarget`、`targetCanAccess`の3つです。`isImplicitEscalation`は3つの論理積、`safeImplicit`はすべての候補が安全のときだけtrueです。生成モジュールは、`generatedImplicit`の行と、定理`generatedImplicitVerdict : safeImplicit generatedImplicit = <TypeScriptの判定>`を出力します。この形は、1.3.0でも、Leanが検査するのはTypeScriptが計算した真偽値の論理積です。

English: paths without `iam:PassRole` use a separate structure `ImplicitPath` with three Booleans (`canChange`, `runsAsTarget`, `targetCanAccess`). `isImplicitEscalation` is their conjunction and `safeImplicit` holds only if every candidate is safe. The generated module emits the rows `generatedImplicit` and the theorem `generatedImplicitVerdict : safeImplicit generatedImplicit = <the TypeScript verdict>`. For this shape, in 1.3.0 too, Lean checks the conjunction of Booleans that TypeScript computed.

## ロール自身がIAMを書き換える経路（`PolicyWritePath`、`PG-IAM-005`）

形は3つです。自分のロールへのポリシーの付与（`iam:PutRolePolicy`、`iam:AttachRolePolicy`）、別のロールの信頼ポリシーの書き換え（`iam:UpdateAssumeRolePolicy`、乗っ取り）、ロールを作ってポリシーを付ける組（`iam:CreateRole`と付与のアクション、作成して付与）です。形の名前`shape`は説明用で、判定には使いません。持つ真偽値は次の3つです。

- `canWrite`: 主体が、その形のアクションを、対象を表しうるResourceに対して持つ
- `reachesAfterWrite`: 書き換えの後に保護バケットに届く。自分への付与と作成して付与では、任意の権限を付けられるため常にtrue。乗っ取りでは、対象ロールが今バケットに届くとき
- `notExempt`: 主体が`allowedPolicyWriters`になく、乗っ取りでは対象ロールが`allowedPassRoleTargets`にもない

除外された候補も`notExempt := false`の行として出力するため、除外の扱いもLeanが検査します。`isPolicyWriteEscalation`は3つの論理積、`safePolicyWrite`はすべての候補が安全のときだけtrueです。生成モジュールは`generatedPolicyWrite`の行と、定理`generatedPolicyWriteVerdict`を出力します。Leanのコアには、`completePolicyWriteEscalationIsUnsafe`と`exemptPolicyWriteIsSafe`もあります。ResourceがロールのARNを表しうるかの判定はTypeScriptの側にあり、Leanはそれを検査しません。

English: the three shapes are a self-grant (`iam:PutRolePolicy` or `iam:AttachRolePolicy` on the own role), a take-over (`iam:UpdateAssumeRolePolicy` on another role), and a creation grant (`iam:CreateRole` with a grant action); `shape` is for explanation only. The three Booleans are `canWrite`, `reachesAfterWrite` (always true for a self-grant and a creation grant, which can grant any permission; for a take-over, the target role reaches the bucket today), and `notExempt` (the principal is not in `allowedPolicyWriters`, and for a take-over the target is not in `allowedPassRoleTargets`). Exempt candidates are emitted as rows with `notExempt := false`, so Lean checks the exemption too. The module emits `generatedPolicyWrite` and the theorem `generatedPolicyWriteVerdict`. The core also proves `completePolicyWriteEscalationIsUnsafe` and `exemptPolicyWriteIsSafe`. Whether a Resource may denote a role ARN is decided in TypeScript and is not checked by Lean.
spec `proofgate-coverage-expansion`は、同じ`PolicyWritePath`の行に、さらに2つの形を載せました。Leanは変えておらず、`shape`は説明用のラベルで、定理は読みません。(1) `"credential-grant"`（Step 2）: ユーザーの資格情報を作る`iam:CreateAccessKey`、`iam:CreateLoginProfile`、`iam:UpdateLoginProfile`（`PG-IAM-005`）。(2) `"public-role"`（Step 3）: CognitoのIDプールのゲストロール（`PG-IAM-006`）。`canWrite`は「公開されている」、`reachesAfterWrite`は「ロールが保護バケットに届く」、`notExempt`は「ロールが`allowedPassRoleTargets`にない」です。どちらも、Leanが検査するのは、TypeScriptが計算した3つのBooleanの論理積です。
English: spec `proofgate-coverage-expansion` put two more shapes in the same `PolicyWritePath` rows. Lean is unchanged and `shape` is a label that no theorem reads. (1) `"credential-grant"` (Step 2): `iam:CreateAccessKey`, `iam:CreateLoginProfile`, `iam:UpdateLoginProfile` (`PG-IAM-005`). (2) `"public-role"` (Step 3): the guest role of a Cognito identity pool (`PG-IAM-006`), where `canWrite` means "is public", `reachesAfterWrite` means "the role reaches a protected bucket", and `notExempt` means "the role is not in `allowedPassRoleTargets`". For both, Lean checks the conjunction of three Booleans that TypeScript computes.
Step 4は、3つ目の形`"public-policy"`を載せました。`PG-IAM-006`の、公開されたバケットポリシーのStatement（`Principal: *`のAllow）です。`canWrite`は「公開されている」（常にtrue）、`reachesAfterWrite`は「Statementが保護バケットに届く」、`notExempt`は常にtrueです（免除はありません）。Leanが検査するのは、TypeScriptが計算した3つのBooleanの論理積です。
English: Step 4 adds a third label, `"public-policy"` (a public bucket policy statement, `PG-IAM-006`): `canWrite` is "is public" (always true), `reachesAfterWrite` is "the statement reaches a protected bucket", and `notExempt` is always true (no exemption). Lean checks the conjunction of three Booleans that TypeScript computes.

## Leanのプロジェクト

`packages/cdk-plugin/lean`は、2つのライブラリを持ちます。`ProofGate`（照合、表、規則、実装、主定理。プラグインが使う）と、`ProofGateChecks`（以前の実装への反例、証人、観測。仕様の検査で、実行には要らない）です。プラグインは`lake build ProofGate`だけを実行して、初回のビルドを短くします（約10秒）。`lake build`は両方を検査します（CIとテスト）。

English: the Lean project has two libraries: `ProofGate` (matching, tables, the rule, the implementation, the main theorems; used by the plugin) and `ProofGateChecks` (counterexamples to earlier implementations, witnesses, observations; checks of the specification that a run does not need). The plugin runs only `lake build ProofGate`, which keeps the first build short (about 10 seconds). `lake build` checks both (CI and the tests).
