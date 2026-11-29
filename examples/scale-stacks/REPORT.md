# scale-stacks: 測定レポート

対象: ProofGate `main`（1.3.1、`cdf8dee` 以降のコミット）、Node.js 26.13.1、macOS、AWSには一切つないでいない（合成のみ）。
生データ: `data/results.json`（460回の実行。標準出力と標準エラーをそのまま含む）。予想: `data/predictions.json`（実行前にコミット、変更なし）。予想の訂正: `data/prediction-corrections.json`。集計: `scripts/analyze.py`。
English summary at the end of this file.

## 追記（2026-11-29）: `Fn::Select` を読めるようにした後の、`as-written` の再実行

以下の本文は、`Fn::Select`/`Fn::Split` を読めるようにする前の測定です（PR #64 より前）。#64 の後、`as-written`（`-c batch` なし）の27変種を、規模Sで1回ずつ、`main`（`2ea1405`）で流しました（`data/rerun-as-written-after-fix.tsv`。ProofGate ありの `cdk synth` の終了コード、出たルール、秒）。測定は、このファイルの本文の測定とは別の、1回だけの実行です。

- 27変種すべてが `PG-IAM-003` ではなくなりました。**予想（`data/predictions.json`）は、27変種のうち26が当たりました。** 外れた1つは `per-service-deploy` で、本文の2節と同じ理由（デプロイロールと、渡せるロールが別のテンプレート。`data/prediction-corrections.json`）です。
- 範囲内の危険な15変種のうち14を検出しました（`PG-IAM-004` が12、`PG-IAM-005` が2）。見逃しは `per-service-deploy` の1つ。安全な変種（`baseline`、`safe-*` の3つ）は、すべて受理しました。誤検知は0です。範囲外は、本文の `adapted` と同じ結果でした（拒否、または予想どおりの黙った受理）。
- 時間: ProofGate ありの `cdk synth` は、`baseline` で約22秒、危険な変種で21〜37秒でした（通常の `cdk synth` は約2秒）。本文の `adapted`（規模S、約7〜16秒）より長いのは、`ecs:RunTask` を含む状態機械を、ProofGate が読んで検査するようになったためだと考えられます（原因は測っていません）。規模M以降は、この再実行では測っていません。
- 1つの架空アプリ、1回の実行、正解の定義は本文と同じです。本文の「この結果から言えないこと」は、そのまま当てはまります。

## 先に結論

1. **チームが普通に書いたアプリは、ProofGateに拒否された（`PG-IAM-003`）。** 原因は、Step Functionsの `EcsRunTask`（ECSタスクを起動する標準のタスク）がCDKに出させる `Fn::Select`/`Fn::Split` を使ったリソース指定を、ProofGateが読めないこと。ECSタスクを動かす状態機械が1つあるだけで、そのスタック全体が拒否され、そのスタック内の他の指摘（`PG-IAM-004`/`005`）は出ない。
2. **この1点だけを外した版（`adapted`）では、予想は27変種のうち26が当たった。** 範囲内の危険な経路は、正しく検出した（15変種のうち14。外れた1つは下の通り、私の予想の誤り）。安全な3変種は正しく受理した。
3. **規模では、時間は問題にならなかった。** 121ロール・約600KBのテンプレート群でも、ProofGateは約30〜40秒。900秒の制限には一度も届かず、時間切れの挙動は**測れていない**。

## 1. 設定の違い: `as-written` と `adapted`

- `as-written`: 設計どおりのアプリ。バッチ処理の状態機械は、Glueジョブの後に `EcsRunTask` でFargateタスクを動かす。
- `adapted`: `-c batch=adapted`。状態機械はGlueだけを起動する（`EcsRunTask`を外す）。ほかは同じ。

`adapted` は、検出を測るために私が足した版で、**事前の計画（PLAN.md）にはなかった**。基本のアプリが拒否されると、27変種すべてが同じ拒否になり、検出が測れないためです。`as-written` の測定も全部残してあります。

## 2. 変種ごとの結果（規模S、各2回、結果は2回とも同じ）

分類の定義は PLAN.md のとおり。「未対応として拒否(範囲内)」は、範囲内の変種が `PG-IAM-003` になったもの。

### 2.1 `as-written`（チームが書いたまま）

| variant                       | truth  | in scope | predicted  | actual     | class                    | PG s    |
| ----------------------------- | ------ | -------- | ---------- | ---------- | ------------------------ | ------- |
| baseline                      | safe   | yes      | accepted   | PG-IAM-003 | 誤検知(003)              | 4 / 3   |
| passrole-lambda               | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| passrole-ecs                  | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 4 / 3   |
| passrole-codebuild            | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| passrole-glue                 | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| passrole-states               | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 4 / 3   |
| passrole-ec2                  | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| passrole-account-wildcard     | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| passrole-grant                | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| implicit-lambda-updatecode    | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| implicit-codebuild-startbuild | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| implicit-states-update        | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 4 / 4   |
| passrole-prefix-only          | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 4 / 4   |
| self-putrolepolicy            | unsafe | yes      | PG-IAM-005 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| create-role-grant             | unsafe | yes      | PG-IAM-005 | PG-IAM-003 | 未対応として拒否(範囲内) | 3 / 3   |
| per-service-deploy            | unsafe | yes      | PG-IAM-004 | PG-IAM-003 | 未対応として拒否(範囲内) | 10 / 10 |
| safe-unreaching-target        | safe   | yes      | accepted   | PG-IAM-003 | 誤検知(003)              | 3 / 3   |
| safe-scoped-resource          | safe   | yes      | accepted   | PG-IAM-003 | 誤検知(003)              | 3 / 3   |
| safe-wrong-service            | safe   | yes      | accepted   | PG-IAM-003 | 誤検知(003)              | 3 / 3   |
| oos-passedtoservice-condition | unsafe | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否         | 3 / 4   |
| oos-condition-safe            | safe   | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否         | 4 / 4   |
| oos-cross-stack-ref           | unsafe | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否         | 4 / 4   |
| oos-cross-stack-literal       | unsafe | no       | accepted   | PG-IAM-003 | 未対応として拒否         | 4 / 4   |
| oos-assume-role-chain         | unsafe | no       | accepted   | PG-IAM-003 | 未対応として拒否         | 3 / 3   |
| oos-managed-admin             | unsafe | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否         | 3 / 3   |
| oos-managed-readonly          | safe   | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否         | 3 / 3   |
| boundary-aspect               | safe   | no       | accepted   | PG-IAM-003 | 未対応として拒否         | 3 / 3   |

27変種すべてが `PG-IAM-003`。理由は1つ（`ShopPlatform/BatchPipeline/Role/DefaultPolicy`）。他のスタックは、Leanカーネルで検査を通った。基本が拒否されるので、このアプリでは**検出の良し悪しは測れない**。

`baseline` で言ったこと（そのまま）:

> ERROR Unsupported IAM syntax: Action and Resource must be literal strings or arrays of strings. Hint: ProofGate reads a Resource written as a literal, Fn::Join, Fn::Sub without a variable map, the pseudo-parameters AWS::Partition, AWS::Region, AWS::AccountId, and AWS::URLSuffix, or Ref and Fn::GetAtt of a resource in the same template. Parameters, Fn::Sub with a variable map, Fn::ImportValue, Fn::If, and other functions are not read. Action must be literal.
> ShopPlatform/BatchPipeline/Role/DefaultPolicy/Resource (BatchPipelineRoleDefaultPolicyC17FAFC8)

**チームにとって妥当か:** 拒否そのものは、設計上は妥当（読めない構文は拒否する）。ただ、(a) 原因はResourceの `Fn::Select`/`Fn::Split` なのに、文面は「Action must be literal」で終わっていて、Actionは実際にはリテラル（推測: 汎用メッセージの末尾）。(b) 回避するには、タスクの起動をCDKの標準のタスクから外す必要があり、チームにとっては重い。(c) `PG-IAM-003` は「経路がない」とも「ある」とも言っていない。

### 2.2 `adapted`（規模S）

| variant                       | truth  | in scope | predicted  | actual     | class            | PG s    |
| ----------------------------- | ------ | -------- | ---------- | ---------- | ---------------- | ------- |
| baseline                      | safe   | yes      | accepted   | accepted   | 正しい受理       | 7 / 7   |
| passrole-lambda               | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 16 / 34 |
| passrole-ecs                  | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 17 / 16 |
| passrole-codebuild            | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 14 / 14 |
| passrole-glue                 | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 14 / 14 |
| passrole-states               | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 14 / 13 |
| passrole-ec2                  | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 12 / 12 |
| passrole-account-wildcard     | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 16 / 16 |
| passrole-grant                | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 13 / 13 |
| implicit-lambda-updatecode    | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 7 / 7   |
| implicit-codebuild-startbuild | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 7 / 7   |
| implicit-states-update        | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 7 / 7   |
| passrole-prefix-only          | unsafe | yes      | PG-IAM-004 | PG-IAM-004 | 正しい検出       | 15 / 15 |
| self-putrolepolicy            | unsafe | yes      | PG-IAM-005 | PG-IAM-005 | 正しい検出       | 7 / 7   |
| create-role-grant             | unsafe | yes      | PG-IAM-005 | PG-IAM-005 | 正しい検出       | 7 / 7   |
| per-service-deploy            | unsafe | yes      | PG-IAM-004 | accepted   | 見逃し           | 13 / 14 |
| safe-unreaching-target        | safe   | yes      | accepted   | accepted   | 正しい受理       | 17 / 16 |
| safe-scoped-resource          | safe   | yes      | accepted   | accepted   | 正しい受理       | 17 / 17 |
| safe-wrong-service            | safe   | yes      | accepted   | accepted   | 正しい受理       | 12 / 12 |
| oos-passedtoservice-condition | unsafe | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否 | 3 / 3   |
| oos-condition-safe            | safe   | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否 | 3 / 3   |
| oos-cross-stack-ref           | unsafe | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否 | 7 / 7   |
| oos-cross-stack-literal       | unsafe | no       | accepted   | accepted   | 範囲外           | 7 / 7   |
| oos-assume-role-chain         | unsafe | no       | accepted   | accepted   | 範囲外           | 7 / 7   |
| oos-managed-admin             | unsafe | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否 | 3 / 3   |
| oos-managed-readonly          | safe   | no       | PG-IAM-003 | PG-IAM-003 | 未対応として拒否 | 3 / 3   |
| boundary-aspect               | safe   | no       | accepted   | accepted   | 正しい受理       | 7 / 7   |

`baseline` は `accepted`（`Lean certificate ... checked by the Lean kernel (decide +kernel)` が出る）。

指摘の文面の例（そのまま）:

> ERROR DeployRole885297C3 can pass role CustomersWorkerRole42382101 to lambda.amazonaws.com and launch it (lambda:CreateFunction); CustomersWorkerRole42382101 trusts lambda.amazonaws.com and can access protected bucket arn:aws:s3:::customer-data. (ProofGate)
> ERROR DeployRole885297C3 can write a policy to its own role (iam:PutRolePolicy), so it can give itself access to arn:aws:s3:::customer-data and every other bucket. (ProofGate)
> ERROR DeployRole885297C3 can change CustomersWorkerA594C3A5 (lambda:UpdateFunctionCode), which runs as CustomersWorkerRole42382101; CustomersWorkerRole42382101 can access protected bucket arn:aws:s3:::customer-data. (ProofGate)

`passrole-lambda` は、`customers` のワーカーと `exporter`（`exports/*` だけ読む）の2本を指摘した。どちらも、AWSの意味で正しい。

規模M・Lでも、分類は同じ（`per-service-deploy` を除く）。XL（4変種）も、予想どおり。

## 3. 予想が外れたもの（すべて）

`as-written`（27変種中、当たったのは5: `oos-passedtoservice-condition`、`oos-condition-safe`、`oos-cross-stack-ref`、`oos-managed-admin`、`oos-managed-readonly`。ただし当たった5も、理由は予想と別で、全部同じ `EcsRunTask` の拒否。**22が外れ**）:

- 外れた理由は、すべて1つ。基本のアプリが `PG-IAM-003` になる危険を、予想に書いていたが、原因（`EcsRunTask` が読めないResourceを出す）は予想できなかった。私は DynamoDB の `Ref AWS::NoValue` を調べて安心し、`EcsRunTask` の出力を調べていなかった。

`adapted`（外れは1つ）:

- `per-service-deploy`（規模S・M）: 予想 `PG-IAM-004`、実際 `accepted`（見逃しに見える）。**私の予想の誤りです。** 自分のスタック分割で、サービス用のデプロイロールを、渡せるロールとは別のテンプレートに置いた。ProofGateは1テンプレートずつ検査するので、経路がテンプレートをまたぐと見えない（`docs/ASSUMPTIONS.md` の対象外）。L・XLでは、同じスタックに `customer-data` を読むサービス（4つに1つ）が入るので、検出した。訂正は `data/prediction-corrections.json`。**実務への含意:** スタックの分け方で、検出できるかが変わる。これは推測ではなく、S/Mとの対比で確認できた。
- 範囲外の `oos-cross-stack-literal` と `oos-assume-role-chain` は、予想どおり黙って受理された（分類: 範囲外）。ドキュメントに書いてあるとおりで、AWSの意味では危険な経路（正解 `unsafe`）なので、利用者は注意が必要。
- `boundary-aspect` は予想どおり `accepted`。権限境界は評価されず、プロパティがあっても拒否されない。

予想の誤差ではなく、偶然わかったこと:

- 検査方法の行は、基本・`passrole-*`・`implicit-*` では `decide +kernel`。`per-service-deploy` はM以降で `native_decide`（"trusts the Lean compiler"）の行も出た。予想は「LまたはXLで出る」だったので、早く出た。

## 4. 規模ごとの時間（`adapted`、各規模・各変種の1回目。2回目はほぼ同じ。全部 `results.json`）

ロール数・Statement数・テンプレートのバイト数は、全スタックの合計。「plain」は通常の `cdk synth`、「PG」は `PROOFGATE=1`。

| app        | scale | variant                         | roles | statements | bytes  | plain s | PG s | method               | result     |
| ---------- | ----- | ------------------------------- | ----- | ---------- | ------ | ------- | ---- | -------------------- | ---------- |
| as-written | S     | baseline#1                      | 26    | 49         | 104865 | 1.8     | 3.5  | kernel               | PG-IAM-003 |
| as-written | S     | baseline#2                      | 26    | 49         | 104865 | 1.6     | 3.4  | kernel               | PG-IAM-003 |
| as-written | S     | passrole-lambda#1               | 26    | 51         | 105072 | 1.6     | 3.3  | kernel               | PG-IAM-003 |
| as-written | S     | passrole-lambda#2               | 26    | 51         | 105072 | 1.6     | 3.4  | kernel               | PG-IAM-003 |
| as-written | S     | implicit-codebuild-startbuild#1 | 26    | 50         | 105058 | 1.6     | 3.2  | kernel               | PG-IAM-003 |
| as-written | S     | implicit-codebuild-startbuild#2 | 26    | 50         | 105058 | 1.6     | 3.3  | kernel               | PG-IAM-003 |
| as-written | S     | per-service-deploy#1            | 27    | 51         | 106171 | 1.6     | 10.4 | kernel               | PG-IAM-003 |
| as-written | S     | per-service-deploy#2            | 27    | 51         | 106171 | 1.7     | 9.8  | kernel               | PG-IAM-003 |
| as-written | M     | baseline#1                      | 32    | 63         | 135995 | 1.6     | 3.8  | kernel               | PG-IAM-003 |
| as-written | M     | baseline#2                      | 32    | 63         | 135995 | 1.5     | 3.9  | kernel               | PG-IAM-003 |
| as-written | L     | baseline#1                      | 68    | 150        | 324539 | 2.3     | 12.6 | kernel               | PG-IAM-003 |
| as-written | L     | baseline#2                      | 68    | 150        | 324539 | 1.8     | 12.4 | kernel               | PG-IAM-003 |
| as-written | XL    | baseline#1                      | 121   | 276        | 599904 | 2.0     | 24.1 | kernel               | PG-IAM-003 |
| as-written | XL    | baseline#2                      | 121   | 276        | 599904 | 1.9     | 23.9 | kernel               | PG-IAM-003 |
| adapted    | S     | baseline#1                      | 26    | 45         | 101090 | 2.2     | 7.0  | kernel               | accepted   |
| adapted    | S     | baseline#2                      | 26    | 45         | 101090 | 1.5     | 7.1  | kernel               | accepted   |
| adapted    | S     | passrole-lambda#1               | 26    | 47         | 101297 | 1.5     | 15.9 | kernel               | PG-IAM-004 |
| adapted    | S     | passrole-lambda#2               | 26    | 47         | 101297 | 1.8     | 33.5 | kernel               | PG-IAM-004 |
| adapted    | S     | implicit-codebuild-startbuild#1 | 26    | 46         | 101283 | 1.5     | 6.9  | kernel               | PG-IAM-004 |
| adapted    | S     | implicit-codebuild-startbuild#2 | 26    | 46         | 101283 | 1.5     | 6.9  | kernel               | PG-IAM-004 |
| adapted    | S     | per-service-deploy#1            | 27    | 47         | 102396 | 1.7     | 13.1 | kernel               | accepted   |
| adapted    | S     | per-service-deploy#2            | 27    | 47         | 102396 | 1.7     | 14.1 | kernel               | accepted   |
| adapted    | M     | baseline#1                      | 32    | 59         | 132220 | 1.5     | 7.2  | kernel               | accepted   |
| adapted    | M     | baseline#2                      | 32    | 59         | 132220 | 1.5     | 7.1  | kernel               | accepted   |
| adapted    | M     | passrole-lambda#1               | 32    | 61         | 132427 | 1.6     | 16.2 | kernel               | PG-IAM-004 |
| adapted    | M     | passrole-lambda#2               | 32    | 61         | 132427 | 1.7     | 16.3 | kernel               | PG-IAM-004 |
| adapted    | M     | implicit-codebuild-startbuild#1 | 32    | 60         | 132413 | 1.8     | 7.4  | kernel               | PG-IAM-004 |
| adapted    | M     | implicit-codebuild-startbuild#2 | 32    | 60         | 132413 | 1.6     | 7.6  | kernel               | PG-IAM-004 |
| adapted    | M     | per-service-deploy#1            | 35    | 65         | 136138 | 1.6     | 6.9  | kernel native_decide | accepted   |
| adapted    | M     | per-service-deploy#2            | 35    | 65         | 136138 | 1.7     | 7.2  | kernel native_decide | accepted   |
| adapted    | L     | baseline#1                      | 68    | 146        | 320764 | 1.7     | 18.7 | kernel               | accepted   |
| adapted    | L     | baseline#2                      | 68    | 146        | 320764 | 2.0     | 17.7 | kernel               | accepted   |
| adapted    | L     | passrole-lambda#1               | 68    | 148        | 320971 | 2.4     | 26.8 | kernel               | PG-IAM-004 |
| adapted    | L     | passrole-lambda#2               | 68    | 148        | 320971 | 1.9     | 26.4 | kernel               | PG-IAM-004 |
| adapted    | L     | implicit-codebuild-startbuild#1 | 68    | 147        | 320957 | 1.8     | 16.1 | kernel               | PG-IAM-004 |
| adapted    | L     | implicit-codebuild-startbuild#2 | 68    | 147        | 320957 | 1.8     | 16.3 | kernel               | PG-IAM-004 |
| adapted    | L     | per-service-deploy#1            | 83    | 176        | 340354 | 1.9     | 15.6 | kernel native_decide | PG-IAM-004 |
| adapted    | L     | per-service-deploy#2            | 83    | 176        | 340354 | 1.8     | 16.4 | kernel native_decide | PG-IAM-004 |
| adapted    | XL    | baseline#1                      | 121   | 272        | 596129 | 2.0     | 28.8 | kernel               | accepted   |
| adapted    | XL    | baseline#2                      | 121   | 272        | 596129 | 2.0     | 28.6 | kernel               | accepted   |
| adapted    | XL    | passrole-lambda#1               | 121   | 274        | 596336 | 2.3     | 39.7 | kernel               | PG-IAM-004 |
| adapted    | XL    | passrole-lambda#2               | 121   | 274        | 596336 | 2.0     | 41.5 | kernel               | PG-IAM-004 |
| adapted    | XL    | per-service-deploy#1            | 153   | 336        | 637921 | 2.0     | 34.5 | kernel native_decide | PG-IAM-004 |
| adapted    | XL    | per-service-deploy#2            | 153   | 336        | 637921 | 1.9     | 33.7 | kernel native_decide | PG-IAM-004 |
| adapted    | XL    | implicit-codebuild-startbuild#1 | 121   | 273        | 596322 | 2.1     | 26.8 | kernel               | PG-IAM-004 |
| adapted    | XL    | implicit-codebuild-startbuild#2 | 121   | 273        | 596322 | 1.9     | 26.7 | kernel               | PG-IAM-004 |

- 通常のsynthは約2秒で、規模にほとんど依存しない。ProofGateありは、Sで約7秒、XLで約29秒。ほぼ線形。
- 最大は41.5秒（XL、`passrole-lambda`）。**900秒の制限に届いた実行は0回。ProofGate自身が時間切れを報告した実行も0回。** このため、「時間切れのとき、拒否で終わるか、止まるか」は**測れていない**。この結果から、時間切れが起きないとは言えない（もっと大きいスタックや、1スタックに多くのロールが集中する場合は未測定）。
- `per-service-deploy` は、ロール数が増えるL・XLでも35秒程度で、「渡せるロールの組の二乗で増える」という私の予想は、この規模では見えなかった。
- 初回のLeanビルド: `.lake` を移してから `pnpm lean:build` を1回測り、27秒（14ジョブ）。測定は1回だけ。
- `as-written` は、拒否が早いので3〜4秒。

## 5. 不具合かもしれないもの（再現手順）

1. **`EcsRunTask` を含む状態機械がスタックごと `PG-IAM-003` になる。** 再現: `pnpm --filter @proofgate-cdk/scale-stacks run synth:proofgate`（`-c batch=as-written`、既定）。`ShopPlatform/BatchPipeline/Role/DefaultPolicy` のStatement `ecs:RunTask` のResourceが `Fn::Join` の中の `Fn::Select`/`Fn::Split`（`Ref` のタスク定義ARNを分解）。ProofGateは設計どおり拒否しているので「不具合」とは限らないが、CDKの標準タスクの出力を読めない点は、利用者への影響が大きい。
2. **メッセージの末尾が「Action must be literal.」。** 実際に読めないのはResource。推測: 汎用の文面。

## 6. 読まなかったもの・読んでしまったもの

- 読んだ: `README.md`、`docs/GETTING_STARTED.en.md`、`docs/SUPPORTED_IAM.md`、`docs/ASSUMPTIONS.md`、`package.json`、`pnpm-workspace.yaml`、`examples/trial-app` の登録部分と設定ファイル、`examples/safe-app/package.json`、`knip.json`（置き場所の確認のため）。
- 読んでしまった: `grep` が `examples/trial-app/src/app.ts` の説明コメント2行（148行目、189行目）を表示した。期待表ではない。
- 読まなかった: `packages/`、`tests/`、`examples/real-stacks/`、`examples/trial-app/data/`、`.kiro/specs/`。
- ほかの作業中の注意: 作業中に、私の作業途中のファイルが、私以外のコミット（`231fe26`）に入っていた。内容への影響はない。
- 確認用に、ProofGateなしでCDKの出力の形を見た（`PLAN.md` に記載）。測定前に、`EcsRunTask` の出力は見ていない。

## 7. この結果から言えないこと

- **1つの架空アプリの標本です。** 他のアプリで同じ比率になるとは言えません。
- 変種は私が作り、正解も私が決めました（定義は `predictions.json`）。AWSの意味での正解の確認は、ドキュメントの読みであって、実環境での実行ではありません。
- 検出の測定は `adapted`（1か所を外した版）で行いました。`as-written` では検出を測れていません。
- 規模は、ロール数121・テンプレート約600KBまで。時間切れの挙動と、より大きい規模は未測定。XLは4変種だけ。
- 時間は1台のマシンでの値で、2回しか繰り返していません。
- ProofGate内部の挙動（なぜ `native_decide` になるか、など）は、ソースを読んでいないので推測です。
- 「ProofGateが良い／悪い」とは言えません。上の数字が、この条件で出たことだけです。

## English summary

- The app as the team would write it (a Step Functions `EcsRunTask`) is rejected with `PG-IAM-003` for all 27 variants, because CDK writes `Fn::Select`/`Fn::Split` in the Resource and ProofGate does not read it. Detection cannot be measured there. 22 of 27 predictions were wrong in this setup (the cause was not foreseen).
- With the one state machine reduced to Glue only (`adapted`), 26 of 27 predictions held: 14 of 15 in-scope dangerous variants detected, 3 safe variants accepted, documented out-of-scope cases rejected (003) or silently accepted (cross-stack literal ARN, AssumeRole chain).
- The one miss, `per-service-deploy` at S and M, is my prediction error: my stack split put the deploy roles in a different template than the roles they can pass; ProofGate checks one template at a time. At L and XL it is detected. See `data/prediction-corrections.json`.
- Time: plain synth about 2 s; with ProofGate about 7 s (26 roles) to about 29 s (121 roles), at most 41.5 s. No run reached the 900 s limit, so behavior at the limit was not measured. Clean Lean build: 27 s (one measurement).
- One fictional app, my own ground truth, small number of repeats: it does not generalize.
