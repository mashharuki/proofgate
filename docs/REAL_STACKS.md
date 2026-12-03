# 実スタックでの試験結果

この文書は、実際のCDKコードに近い構成（Pattern）でProofGateを試した結果です。PatternはProofGateの対応範囲を決める前に、ふつうのCDKの書き方から選びました。**Patternは標本であり、網羅の主張ではありません。** ここに書いた以外のCDKプロジェクトでProofGateがどう動くかは、この表からは言えません。

対象: `examples/real-stacks`（aws-cdk-lib 2.277.0）。保護対象バケットは`arn:aws:s3:::proofgate-protected-data`です。AWSの認証情報もネットワークも使いません。

## 実行方法

```bash
pnpm build
pnpm real-stacks            # 14 Patternを期待表と比べます（0: 一致、1: 差がある、2: ハーネスの異常）
pnpm real-stacks --cli all   # 実際のcdk synthのCLIでも確かめます（約1分）
pnpm real-stacks --policy-write --cli none   # RS-63〜RS-72（ロール自身がIAMを書き換える経路）
```

1つのPatternを合成するには、`examples/real-stacks`で`pnpm exec cdk synth -c pattern=RS-02`（ProofGateあり: `PROOFGATE=1`）を使います。

## 評価用の14 Pattern（RS-01〜RS-14）

正解（ground truth）はAWSの意味論に基づいてレビューで決めた値で、ProofGateの結果とは独立です。予想（Predicted）は、どのPatternもProofGateで実行する前にコミットしました（`data/predictions.json`）。1.0.1の予想に外れはありませんでした。

1.0.1では14件中8件が`PG-IAM-003`（未対応）でした。主な原因は、リテラルではない`Resource`、管理ポリシー、信頼ポリシーの`Condition`です。後続のspec `proofgate-cdk-construct-support`で、これらの一部を読めるようにしました（`docs/SUPPORTED_IAM.md`）。現在の結果は、その目標どおりです。

| ID    | Pattern                                                         | Ground truth | In scope            | Predicted (1.0.1) | 1.0.1      | 1.0.1 reasons                                                        | Current    | Current class                   |
| ----- | --------------------------------------------------------------- | ------------ | ------------------- | ----------------- | ---------- | -------------------------------------------------------------------- | ---------- | ------------------------------- |
| RS-01 | Literal roles, the data role reaches another bucket             | safe         | yes                 | accepted          | accepted   | -                                                                    | accepted   | correct acceptance              |
| RS-02 | Literal roles, a complete escalation path                       | unsafe       | yes                 | PG-IAM-004        | PG-IAM-004 | -                                                                    | PG-IAM-004 | correct detection               |
| RS-03 | A prefix grant, a ? wildcard, and split Lambda statements       | unsafe       | yes                 | PG-IAM-004        | PG-IAM-004 | -                                                                    | PG-IAM-004 | correct detection               |
| RS-04 | The same path, written as role-level inline policies            | unsafe       | yes                 | PG-IAM-004        | PG-IAM-004 | -                                                                    | PG-IAM-004 | correct detection               |
| RS-05 | A Lambda function with bucket.grantRead                         | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, managed policy, vacuous proof                  | accepted   | correct acceptance              |
| RS-06 | A role with bucket.grantReadWrite                               | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, vacuous proof                                  | accepted   | correct acceptance              |
| RS-07 | A Step Functions state machine that invokes a Lambda function   | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, trust Condition, managed policy, vacuous proof | accepted   | correct acceptance              |
| RS-08 | An ECS Fargate task with grantReadWrite on the task role        | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, vacuous proof                                  | accepted   | correct acceptance              |
| RS-09 | An EventBridge rule with a Lambda target                        | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | managed policy, vacuous proof                                        | accepted   | correct acceptance              |
| RS-10 | A CodeBuild project that can pass any role and create functions | unsafe       | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource                                                 | PG-IAM-004 | correct detection               |
| RS-11 | The escalation path next to an unrelated grantRead              | unsafe       | yes                 | PG-IAM-003        | PG-IAM-003 | non-literal Resource, managed policy                                 | PG-IAM-004 | correct detection               |
| RS-12 | A policy variable in a resource                                 | safe         | yes                 | PG-IAM-003        | PG-IAM-003 | policy variable, vacuous proof                                       | PG-IAM-003 | rejected as unsupported         |
| RS-13 | The escalation path crosses two stacks                          | unsafe       | no (cross-template) | accepted          | accepted   | -                                                                    | accepted   | outside the documented boundary |
| RS-14 | The author acknowledges the finding                             | unsafe       | no (acknowledged)   | accepted          | accepted   | -                                                                    | accepted   | outside the documented boundary |

- 「outside the documented boundary」は、経路がモデルの範囲外にあるPatternです。RS-13は経路が2つのスタックにまたがり、RS-14は作者がCDKの`acknowledge`で指摘を消しています。どちらもProofGateは受理します。
- RS-12は、`Resource`にIAMポリシー変数があるため、今も`PG-IAM-003`です（正解はsafeですが、変数は評価しません）。

## ホールドアウトの8 Pattern（RS-15〜RS-22）

規則の設計に使わず、正解と予想を実装の前にコミットし（`data/holdout-predictions.json`）、実装の後に1回だけ実行しました（`data/holdout-results.json`）。8件すべてが予想どおりでした。

| ID    | Pattern                                                                        | Ground truth | In scope            | 1.0.1      | Predicted after | Observed after | Class                           | Reasons        |
| ----- | ------------------------------------------------------------------------------ | ------------ | ------------------- | ---------- | --------------- | -------------- | ------------------------------- | -------------- |
| RS-15 | An API Gateway REST API with a Lambda integration                              | safe         | yes                 | PG-IAM-003 | PG-IAM-003      | PG-IAM-003     | rejected as unsupported         | managed policy |
| RS-16 | An SQS queue with grantSendMessages to a Lambda function                       | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-17 | A DynamoDB table with grantReadWriteData to a Lambda function                  | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-18 | A Lambda function with an S3 event source                                      | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-19 | A KMS key with grantEncryptDecrypt to a role                                   | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-20 | A deploy role passes an unnamed execution role that reads the protected bucket | unsafe       | yes                 | PG-IAM-003 | PG-IAM-004      | PG-IAM-004     | correct detection               | -              |
| RS-21 | A deploy role passes an unnamed execution role that reads another bucket       | safe         | yes                 | PG-IAM-003 | accepted        | accepted       | correct acceptance              | -              |
| RS-22 | A deploy role passes an imported role                                          | unsafe       | no (cross-template) | accepted   | accepted        | accepted       | outside the documented boundary | -              |

- RS-15は、API Gatewayのログ用ロールが、表にない管理ポリシー`AmazonAPIGatewayPushToCloudWatchLogs`を使うため、今も`PG-IAM-003`です。
- RS-20とRS-21は、実装から完全には独立していません。値リゾルバの欠陥を見つけた単体テストが、この2つの構成を写しているためです。

## npmの1.1.1を使った試用（2026-11-20）

この試用アプリは、2026-11-22にリポジトリの`examples/trial-app`へ移しました。変種の一覧、予想、実行の記録はそこにあります（`pnpm --filter @proofgate-cdk/trial-app variants`）。

npmから`@proofgate-cdk/cdk-plugin@1.1.1`を入れた、リポジトリの外の小さなCDKアプリで試しました（aws-cdk-lib 2.277.0、保護バケットは名前を固定した`arn:aws:s3:::proofgate-trial-customer-data`）。各構成の予想は実行の前に書きました。18構成すべてが予想どおりでした。ProofGateなしの`cdk synth`は、すべて成功しました。この試用アプリはリポジトリに含めていません。

| 構成                 | 内容                                                                                                          | ProofGateあり                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `safe`               | `grantRead`で保護バケットを読むLambda                                                                         | 受理                              |
| `risky`              | safeに、実行ロールを`role.roleArn`で渡せる`iam:PassRole`と`lambda:CreateFunction`を持つデプロイ用ロールを追加 | `PG-IAM-004`                      |
| `apigw`              | REST API（CDKがログ用ロールに管理ポリシー`AmazonAPIGatewayPushToCloudWatchLogs`を付ける）                     | `PG-IAM-003`                      |
| `apigw-no-log-role`  | apigwに`cloudWatchRole: false`                                                                                | 受理                              |
| `parameter`          | バケット名をCloudFormationパラメータで受け取るStatement                                                       | `PG-IAM-003`                      |
| `sqs`                | SQSのイベントソース                                                                                           | 受理                              |
| `dynamodb`           | `grantReadWriteData`                                                                                          | 受理                              |
| `stepfunctions`      | LambdaをStep Functionsから呼ぶ                                                                                | 受理                              |
| `ecs`                | Fargateのタスクロールが保護バケットを読む                                                                     | 受理                              |
| `all-risky`          | sqs、dynamodb、stepfunctions、ecs、riskyの全部                                                                | `PG-IAM-004`（経路は1本）         |
| `pass-wildcard`      | `iam:PassRole`を`arn:aws:iam::*:role/*`で許可                                                                 | `PG-IAM-004`                      |
| `pass-prefix`        | `iam:PassRole`を`role/TrialStack-*`（アカウントはトークン）で許可                                             | `PG-IAM-004`                      |
| `grant-pass`         | `role.grantPassRole(deployer)`                                                                                | `PG-IAM-004`                      |
| `update-pair`        | 作成ではなく、設定の更新とコードの更新                                                                        | `PG-IAM-004`                      |
| `update-config-only` | 設定の更新だけ                                                                                                | 受理（見逃しの候補）              |
| `admin-managed`      | デプロイ用ロールに`AdministratorAccess`                                                                       | `PG-IAM-003`                      |
| `cross-stack`        | デプロイ用ロールを別スタックに置き、ARNをスタック間参照で渡す                                                 | `PG-IAM-003`（`Fn::ImportValue`） |
| `acknowledged`       | riskyを`acknowledge`で抑止                                                                                    | 受理（範囲外）                    |

この試用で分かったこと:

- `update-config-only`は、今の規則の定義どおり受理されます。規則は、既存の関数の乗っ取りを「設定の更新とコードの更新の両方」がそろったときだけ数えるためです。ところがAWSのAPIリファレンスでは、`UpdateFunctionConfiguration`だけで実行ロール（`Role`）とレイヤー（`Layers`、ほかのアカウントのものも可）を変えられます。そのため、コードの更新なしで任意のコードを動かせる可能性があります。修正タスクとして扱います（`CHANGELOG.md`を参照）。
- `ecs`のタスクロールは保護バケットを読めますが、指摘は出ません。`PG-IAM-004`が見るのはLambdaを使う経路だけで、`iam:PassRole`と`ecs:RunTask`のようなECSの経路は検査の対象外です。
- `cross-stack`は、ARNをスタック間参照で渡したため`PG-IAM-003`になりました。ARNを文字列で直接書いた場合（RS-13）は受理されます。
- 保護バケットには`bucketName`を付けて、リテラルのARNで指定しました。名前のないバケットを保護対象にすると経路を見逃します（`docs/ASSUMPTIONS.md`）。

## 構成の試し（RS-23〜RS-38）と起動サービス（RS-39〜RS-47）（spec proofgate-brushup、2026-11-21）

よく使うCDKの構成16個を、1.1.2と今のコードで試しました。今のコードの結果は、実装の前にコミットした予想（`examples/real-stacks/data/construct-probe-predictions.json`）とすべて一致しました。どれも危険な経路はありません（正解は安全）。1.1.2では5件が`PG-IAM-003`でした。原因は、管理ポリシー`AWSLambdaVPCAccessExecutionRole`、IAMリソースのないテンプレート（2件）、`Fn::Sub`（2件）です。

| ID    | 構成                                                           | 1.1.2      | 今のコード |
| ----- | -------------------------------------------------------------- | ---------- | ---------- |
| RS-23 | VPC内のLambda関数                                              | PG-IAM-003 | accepted   |
| RS-24 | X-Rayのトレースを有効にしたLambda関数                          | accepted   | accepted   |
| RS-25 | logRetentionを付けたLambda関数                                 | accepted   | accepted   |
| RS-26 | 専用のロググループを持つLambda関数                             | accepted   | accepted   |
| RS-27 | Lambdaを購読するSNSトピック                                    | accepted   | accepted   |
| RS-28 | Kinesisストリームの`grantRead`                                 | accepted   | accepted   |
| RS-29 | Secrets Managerのシークレットの`grantRead`                     | accepted   | accepted   |
| RS-30 | Cognitoのユーザープール                                        | PG-IAM-003 | accepted   |
| RS-31 | 保護対象バケットをS3オリジンにしたCloudFront                   | PG-IAM-003 | accepted   |
| RS-32 | 保護対象バケットへのBucketDeployment                           | PG-IAM-003 | accepted   |
| RS-33 | SSMを呼ぶAwsCustomResource                                     | accepted   | accepted   |
| RS-34 | インラインのbuildspecを持つCodeBuildプロジェクト               | accepted   | accepted   |
| RS-35 | ALB付きのFargateサービス                                       | accepted   | accepted   |
| RS-36 | Lambdaを呼ぶEventBridgeの定期ルール                            | accepted   | accepted   |
| RS-37 | `autoDeleteObjects`を付けたバケット                            | PG-IAM-003 | accepted   |
| RS-38 | アカウントとリージョンから作ったSSMのStatementを持つLambda関数 | accepted   | accepted   |

起動サービスの9 Patternは、`pnpm real-stacks --launch`で試します。今のコードの結果は、予想（`launch-probe-predictions.json`）とすべて一致しました。1.1.2は、危険な8件のうち7件を受理していました（見逃し）。RS-40は、インスタンスプロファイルを読めなかったため`PG-IAM-003`でした。

| ID    | 構成                                                               | 正解                   | 1.1.2      | 今のコード |
| ----- | ------------------------------------------------------------------ | ---------------------- | ---------- | ---------- |
| RS-39 | `iam:PassRole`と`ecs:RunTask`                                      | 危険                   | accepted   | PG-IAM-004 |
| RS-40 | `iam:PassRole`と`ec2:RunInstances`（インスタンスプロファイル付き） | 危険                   | PG-IAM-003 | PG-IAM-004 |
| RS-41 | `iam:PassRole`と`codebuild:CreateProject`                          | 危険                   | accepted   | PG-IAM-004 |
| RS-42 | `iam:PassRole`と`cloudformation:CreateStack`                       | 危険                   | accepted   | PG-IAM-004 |
| RS-43 | `iam:PassRole`と`states:CreateStateMachine`                        | 危険                   | accepted   | PG-IAM-004 |
| RS-44 | Lambdaの経路で、データロールが`s3:GetObjectVersion`だけ            | 危険                   | accepted   | PG-IAM-004 |
| RS-45 | Lambdaの経路で、データロールが`s3:PutBucketPolicy`だけ             | 危険                   | accepted   | PG-IAM-004 |
| RS-46 | RS-39から`ecs:RunTask`を除いたもの                                 | 安全                   | accepted   | accepted   |
| RS-47 | ProofGateの知らないサービスを信頼する、渡せるロール                | 不明（危険として記録） | accepted   | PG-IAM-003 |

## インシデントの形をしたPattern（RS-48〜RS-53）とpathfinding.cloudの91経路（Step 7、2026-11-22）

公開されたインシデントや攻撃手法の形をしたPatternを6つ作り、実行の前に予想をコミットしてから（`examples/real-stacks/data/incident-probe-predictions.json`）、`pnpm real-stacks --incident`で試しました。結果は`incident-probe-results.json`にあります。分類は`.kiro/steering/direction-research.md`のものです（A: PassRoleと起動アクション、B: 既存リソースの書き換え、C: 自己昇格、C': ロールの連鎖、D: リソースポリシーによる露出）。正解はすべて「危険」です。

| ID    | 構成                                                                                     | 分類 | 予想       | 結果       |
| ----- | ---------------------------------------------------------------------------------------- | ---- | ---------- | ---------- |
| RS-48 | Sysdig 2025型: 既存のLambda関数のコード更新（`lambda:UpdateFunctionCode`）               | B    | accepted   | accepted   |
| RS-49 | Unit 42 2024型: `iam:AttachRolePolicy`を`*`に                                            | C    | accepted   | accepted   |
| RS-50 | Capital One風: `iam:PassRole`を`*`、`ec2:*`、バケットを読むインスタンスロール            | A    | PG-IAM-004 | PG-IAM-004 |
| RS-51 | 暗号資産の採掘型: `iam:PassRole`を`*`、`ecs:RunTask`                                     | A    | PG-IAM-004 | PG-IAM-004 |
| RS-52 | ロールの連鎖: パイプラインのロールが、アカウントを信頼するデータロールを`sts:AssumeRole` | C'   | accepted   | PG-IAM-003 |
| RS-53 | バケットを読むロールで動く関数の、公開関数URL（`AuthType: NONE`）                        | D    | accepted   | accepted   |

- 分類Aの2件は検出しました。見逃しは、まだ対応していない分類B、C、Dの3件で、予想どおりです。
- RS-52は、予想では受理でしたが、拒否（`PG-IAM-003`）でした。CDKの`AccountPrincipal`は`Fn::Join`と`Ref AWS::Partition`で書かれ、信頼ポリシーの中では読めないためです。リテラルのアカウントARNなら、このテンプレートは受理され、連鎖は見逃します。
- RS-48は、Sysdigの報告（2025-11-28）と同じ形です。`proofgate-implicit-role-paths`の最初の対象です。

次に、Datadogの[pathfinding.cloud](https://pathfinding.cloud/)（Apache-2.0）のAWSの91経路を、「攻撃者ロール（必要な権限）と、保護バケットを読む対象ロール」の2ロールのモデルにして、ProofGateが指摘するかを測りました（`tests/pathfinding-benchmark.test.ts`、データは`tests/data/pathfinding-cloud/`）。予想（`predictions.json`）は実行前にコミットしました。

| 分類                | 経路数 | `PG-IAM-004` | `PG-IAM-003` | 受理（見逃し） |
| ------------------- | ------ | ------------ | ------------ | -------------- |
| `new-passrole`      | 47     | 44           | 1            | 2              |
| `existing-passrole` | 22     | 0            | 0            | 22             |
| `principal-access`  | 14     | 0            | 0            | 14             |
| `self-escalation`   | 8      | 0            | 0            | 8              |

- 指摘したのは44件です。`new-passrole`の47件のうち44件（`cloudformation-005`はPassRoleのない経路で、受理）です。`existing-passrole`（22件、PassRoleのない経路）、`principal-access`（14件）、`self-escalation`（8件）は、まだ対応していないため、すべて受理です。
- 予想と違ったのは3件です。`cognitoidentity-001`は、予想より良く検出しました。`apprunner-001`は、信頼先のサービス（`tasks.apprunner.amazonaws.com`）が起動アクションの表の値（`bullet.amazonaws.com`）と違うため、検出ではなく`PG-IAM-003`で拒否しました。`gamelift-001`は**見逃し**です。フリートのインスタンスロールは`ec2.amazonaws.com`を信頼しますが、表は`gamelift:CreateFleet`を`gamelift.amazonaws.com`に結びつけているため、信頼先が一致しません。EMRやImage Builderのように、EC2のインスタンスロールを渡すサービスでも同じ種類のずれが起こりえます。直す案は「起動サービスがインスタンスプロファイルを渡すときは、`ec2.amazonaws.com`への信頼も数える」です。指摘を増やす方向だけの変更で、別のspecで扱います。
- 上の2件（`apprunner-001`、`gamelift-001`）は、同じ日に直しました（`launch-supplements.ts`）。直した後は、91件中46件を指摘し、45件が受理（まだ対応していない分類B、C）です。
- ベンチマークのモデルの誤りが2件ありました（`cloudformation-004`、`batch-001`）。モデルを直して、`results.json`に書きました。
- このベンチマークは、攻撃の前提（権限の組み合わせ）だけを再現します。実際に攻撃が成立するかは見ていません。

## PassRoleの要らない経路（RS-54〜RS-62、spec proofgate-implicit-role-paths、2026-11-22）

9つのPatternを、実装の前に予想をコミットしてから（`implicit-probe-predictions.json`）、`pnpm real-stacks --implicit`で試しました。実装前の`main`では、9件すべてが受理でした（危険な5件と、特定できないロールの1件は見逃し）。実装後は、予想とすべて一致しました。

| ID    | 構成                                                                | `main`（実装前） | 予想       | 結果       |
| ----- | ------------------------------------------------------------------- | ---------------- | ---------- | ---------- |
| RS-54 | `lambda:UpdateFunctionCode`、関数のロールがバケットを読む           | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-55 | `lambda:UpdateFunctionConfiguration`、同上                          | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-56 | `codebuild:StartBuild`、プロジェクトのロールがバケットを読む        | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-57 | `codebuild:StartBuildBatch`、同上                                   | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-58 | `states:UpdateStateMachine`、ステートマシンのロールがバケットを読む | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-59 | `StartBuild`を、バケットに届かない別のプロジェクトのARNに絞る       | accepted         | accepted   | accepted   |
| RS-60 | 関数のロールが別のバケットだけを読む                                | accepted         | accepted   | accepted   |
| RS-61 | 関数のロールがパラメータ（特定できない）                            | accepted         | PG-IAM-003 | PG-IAM-003 |
| RS-62 | 自分自身が動いている関数を変更するロール                            | accepted         | accepted   | accepted   |

- RS-48（Sysdig 2025型）は、実装前は見逃しでしたが、実装後は`PG-IAM-004`です。
- RS-59は、リゾルバの絞り込み（`GetAtt Arn`を`*`ではなくARNにする）の確認です。`*`と読んでいたら、プロジェクトAに一致して誤検出になります。
- pathfinding.cloudの91経路は、52件を指摘するようになりました（修正前46件）。増えたのは、`lambda-003`、`lambda-004`、`lambda-005`、`codebuild-002`、`codebuild-003`、`stepfunctions-002`の6件です。指摘は52件、受理は39件（PassRoleの要らない残り16件、`principal-access`の14件、`self-escalation`の8件、`new-passrole`の1件）です。

## ロール自身がIAMを書き換える経路（RS-63〜RS-72、spec proofgate-self-escalation、2026-11-22）

10のPatternを、ルールのコードを書く前に予想をコミットしてから（`policy-write-probe-predictions.json`）、`pnpm real-stacks --policy-write`で試しました。実装前の`main`では、10件すべてが受理でした（`policy-write-probe-baseline.json`）。実装後の結果は`policy-write-probe-results.json`にあります。

| ID    | 構成                                                                  | `main`（実装前） | 予想       | 結果       |
| ----- | --------------------------------------------------------------------- | ---------------- | ---------- | ---------- |
| RS-63 | 自分のロールに`iam:PutRolePolicy`                                     | accepted         | PG-IAM-005 | PG-IAM-005 |
| RS-64 | 自分のロールに`iam:AttachRolePolicy`                                  | accepted         | PG-IAM-005 | PG-IAM-005 |
| RS-65 | `iam:PutRolePolicy`を`arn:aws:iam::*:role/*`に                        | accepted         | PG-IAM-005 | PG-IAM-005 |
| RS-66 | 誰も使えない別のロールに`iam:PutRolePolicy`                           | accepted         | accepted   | accepted   |
| RS-67 | バケットを読むロールに`iam:UpdateAssumeRolePolicy`                    | accepted         | PG-IAM-005 | PG-IAM-005 |
| RS-68 | バケットに届かないロールに`iam:UpdateAssumeRolePolicy`                | accepted         | accepted   | accepted   |
| RS-69 | 作成して付与: `iam:CreateRole`と`iam:AttachRolePolicy`を`role/ci-*`に | accepted         | PG-IAM-005 | PG-IAM-005 |
| RS-70 | 作成して付与: `role/ci-*`と`role/data-*`、アカウントは`*`             | accepted         | accepted   | PG-IAM-005 |
| RS-71 | 管理者ロール（`Action: "*"`を`*`に）                                  | accepted         | PG-IAM-005 | PG-IAM-005 |
| RS-72 | 意図してIAMを書き換えるロールを`allowedPolicyWriters`に入れる         | accepted         | accepted   | accepted   |

- 予想と違ったのはRS-70だけです。間違っていたのは予想のほうでした。`iam:CreateRole`の`Path`にはコロンを使えるため（IAM APIリファレンス）、`Path`が`/ci-a:role/data-/`のロールのARNは、アカウントが`*`の2つのパターンの両方に一致します。利用者の承認を得て、正解を「安全」から「危険」に直しました（予想とベースラインのファイルは直していません）。
- RS-72は、作者が承知した経路です（範囲外、`allowedPolicyWriters`）。
- インシデントの形のRS-49（Unit 42 2024型、`iam:AttachRolePolicy`を`*`に）は、実装前は見逃しでしたが、今は`PG-IAM-005`です。
- 最初の実行は、ハーネスの異常で止まりました。実スタックのランナーが、結果として`PG-IAM-003`と`PG-IAM-004`しか知らなかったためです。ランナーを直してから試しました。
- ほかのPattern群（評価用、ホールドアウト、構成の試し、起動サービス、PassRoleの要らない経路、2回目の試し）は、結果が変わらず、`PG-IAM-005`も出ません。
- pathfinding.cloudの91経路は、60件を指摘するようになりました（実装前52件）。増えたのは、予想した`iam-005`、`iam-009`、`iam-012`、`iam-014`、`iam-017`、`iam-019`、`iam-020`、`iam-021`の8件で、すべて`PG-IAM-005`です。受理は31件（PassRoleの要らない残り16件、`principal-access`の8件、`self-escalation`の6件、`new-passrole`の1件）です。

## 構成の試し、2回目（RS-73〜RS-84、Step 7、2026-11-22）

実際のCDKでよく使う構成12個を、実行の前に予想をコミットして（`trial2-predictions.json`）から、`pnpm real-stacks --trial2`で試しました。12件すべて予想どおりでした（結果は`trial2-results.json`）。

| ID    | 構成                                                          | 正解 | 予想       | 結果       |
| ----- | ------------------------------------------------------------- | ---- | ---------- | ---------- |
| RS-73 | Kinesis Data Firehoseの配信ストリームが保護対象バケットへ書く | 安全 | accepted   | accepted   |
| RS-74 | Glueジョブのロールに管理ポリシー`AWSGlueServiceRole`          | 安全 | PG-IAM-003 | PG-IAM-003 |
| RS-75 | S3ソース（保護対象バケット）とCodeBuildのCodePipeline         | 安全 | PG-IAM-003 | PG-IAM-003 |
| RS-76 | LambdaオーソライザーつきのHTTP API                            | 安全 | accepted   | accepted   |
| RS-77 | DynamoDBストリームからLambda                                  | 安全 | accepted   | accepted   |
| RS-78 | Lambdaデータソースつきの AppSync API                          | 安全 | accepted   | accepted   |
| RS-79 | 認証なしのCognito IDプールのロールが保護対象バケットを読む    | 危険 | accepted   | accepted   |
| RS-80 | `iam:PassRole`と`sagemaker:CreateNotebookInstance`            | 危険 | PG-IAM-004 | PG-IAM-004 |
| RS-81 | AWS Backupのプランと選択                                      | 安全 | PG-IAM-003 | PG-IAM-003 |
| RS-82 | AWS Configのレコーダーと管理ポリシー`AWS_ConfigRole`          | 安全 | PG-IAM-003 | PG-IAM-003 |
| RS-83 | `AmazonSSMManagedInstanceCore`つきのEC2インスタンス           | 安全 | PG-IAM-003 | PG-IAM-003 |
| RS-84 | EventBridge Schedulerのスケジュール                           | 安全 | accepted   | accepted   |

- 拒否（`PG-IAM-003`）は12件中5件です。4件は、読む管理ポリシー3件以外の管理ポリシーです（Glue、Backup、Config、SSMの`AmazonSSMManagedInstanceCore`）。1件（RS-75）は、CodePipelineのロールの信頼ポリシーが、アカウントを`Fn::Join`と`Ref AWS::Partition`で書いたAWSプリンシパルで、読めないためです。どれも、指摘ではなく、Fail Closedの拒否です。導入の障害になりやすいため、対応するかどうかを提案しました（下）。
- 見逃しは、RS-79（認証なしのCognito IDプール、分類D）の1件で、予想どおりです。
- RS-80（SageMaker）は、起動サービスの表で検出しました。

なお、候補1は同じ日に行いました（`Fn::Join`などで書かれたAWSプリンシパルを、リテラルと同じように無視する）。RS-75とRS-52は、その後、受理です（RS-52は、予想どおりの見逃しに戻りました）。

候補2も行いました（SSM、Glue、Backupの管理ポリシーを読む。`AWS_ConfigRole`は、アクションが3775個と大きいため、まだ読みません）。RS-74、RS-81、RS-83は、その後、受理です。RS-82は、拒否のままです。

次の2つは、PG-IAM-003を減らす変更の候補です。どちらも、受理を増やす（許容側へ動く）変更なので、あなたの承認が要ります。

1. 信頼ポリシーのAWSプリンシパル（アカウント）が`Fn::Join`などで書かれていても、リテラルと同じように無視して読む（今は、リテラルのAWSプリンシパルは無視して受理し、`Fn::Join`の形だけを拒否しています）。
2. 管理ポリシーの表に、ドキュメントで内容を読んでから、`AmazonSSMManagedInstanceCore`などを足す。S3のStatementを含むポリシーは、リソースまで正確に写す必要があります。

## ほかのサービスのPassRoleの要らない経路（RS-85〜RS-95、spec proofgate-coverage-expansion、2026-11-30）

11のPatternを、規則のコードより前に予想を書いてから（`coverage-probe-predictions.json`）、`pnpm real-stacks --coverage`で試しました。変更前のコードでは11件すべてが受理でした（危険な8件と、特定できないロールの1件は見逃し、`coverage-probe-baseline.json`）。変更後は、予想とすべて一致しました（`coverage-probe-results.json`）。

| ID    | 構成                                                                                      | `main`（実装前） | 予想       | 結果       |
| ----- | ----------------------------------------------------------------------------------------- | ---------------- | ---------- | ---------- |
| RS-85 | `ssm:SendCommand`、インスタンスのロールがバケットを読む                                   | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-86 | `ssm:StartSession`、同上                                                                  | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-87 | `ssm:SendCommand`、インスタンスのロールが別のバケットだけを読む                           | accepted         | accepted   | accepted   |
| RS-88 | `ec2:CreateLaunchTemplateVersion`、起動テンプレートのプロファイルのロールがバケットを読む | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-89 | `ecs:ExecuteCommand`、タスクロールがバケットを読む                                        | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-90 | `sagemaker:CreatePresignedNotebookInstanceUrl`、ノートブックのロールがバケットを読む      | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-91 | `apprunner:UpdateService`、インスタンスロールがバケットを読む                             | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-92 | `batch:SubmitJob`、ジョブロールがバケットを読む                                           | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-93 | `bedrock-agentcore:InvokeCodeInterpreter`、実行ロールがバケットを読む                     | accepted         | PG-IAM-004 | PG-IAM-004 |
| RS-94 | `ecs:ExecuteCommand`、タスクロールがパラメータ（特定できない）                            | accepted         | PG-IAM-003 | PG-IAM-003 |
| RS-95 | `ssm:SendCommand`をドキュメントのARNだけに許す                                            | accepted         | accepted   | accepted   |
- 既存のPatternの組（評価用、ホールドアウト、構成の試し、起動サービス、インシデント、PassRoleの要らない経路、IAMの書き換え、2回目の試し）と、trial-appの24の変形と8つの解答は、各ファイルに記録された最新の結果と同じでした。1件だけ、ホールドアウトのRS-15が受理になりました（`holdout-results.json`の記録は`PG-IAM-003`）。原因はこの変更ではなく、2026-11-21に管理ポリシー`AmazonAPIGatewayPushToCloudWatchLogs`を読むようにしたことです（trial-appの`apigw`と同じ）。RS-15は新しい8つの型を含みません。記録のファイルは編集していません。
- pathfinding.cloudの91経路は、72件を指摘するようになりました（変更前60件）。増えたのは、予想した12件（`ssm-001`、`ssm-002`、`ec2-002`、`ec2instanceconnect-003`、`ec2-005`、`ecs-006`、`sagemaker-004`、`sagemaker-005`、`apprunner-002`、`batch-002`、`bedrock-002`、`bedrock-004`）です。受理は19件（`bedrock-007`、`glue-002`、`cloudformation-002`、`cloudformation-005`、`codedeploy-001`、`principal-access`の8件、`self-escalation`の6件）です。残りの穴は`docs/COVERAGE.md`にあります。
- RS-89の正解は、実行中のタスクでECS Execが有効だと仮定しています（タスク定義からは見えません）。

## ユーザーの資格情報を作る経路（RS-96〜RS-99、spec proofgate-coverage-expansion、Step 2、2026-11-30）

3つのPatternの予想をコミットしてから（`credential-probe-predictions.json`）、`pnpm real-stacks --credentials`で試しました。変更前のコードでは3件とも受理でした（`credential-probe-baseline.json`）。

| ID    | 構成                                                                     | 正解                   | 変更前   | 予想       | 結果       |
| ----- | ------------------------------------------------------------------------ | ---------------------- | -------- | ---------- | ---------- |
| RS-96 | `iam:CreateAccessKey`を`*`に対して持つ                                   | unsafe                 | accepted | PG-IAM-005 | PG-IAM-005 |
| RS-97 | `iam:CreateLoginProfile`を`arn:aws:iam::*:user/*`に対して持つ            | unsafe                 | accepted | PG-IAM-005 | PG-IAM-005 |
| RS-98 | `iam:CreateAccessKey`をロールのARN（アカウントが`*`）に対して持つ        | unsafe（予想ではsafe） | accepted | accepted   | PG-IAM-005 |
| RS-99 | `iam:CreateAccessKey`を、アカウントと名前が固定のロールのARNに対して持つ | safe                   | accepted | accepted   | accepted   |
- RS-98だけが予想と違いました。予想が間違っていました。パターンの`*`はコロンも表せ、ユーザーの`Path`にはコロンを使えます（IAM API Reference, CreateUser, 2026-11-30に確認）。`Path`が`/x:role/ci-/`のユーザーのARNは、`arn:aws:iam::*:role/ci-*`に一致します。RS-70と同じ事情です。正解をsafeからunsafeに直しました（予想のファイルは編集していません）。
- 安全な形を確かめるため、RS-99を足しました。予想は、実行の前に別のファイルでコミットしました（`credential-probe-predictions-2.json`）。
- ほかのPatternの組とtrial-appの結果は変わりませんでした。
- pathfinding.cloudの91経路は、78件を指摘するようになりました（変更前72件）。増えたのは、予想した6件（`iam-002`、`iam-003`、`iam-004`、`iam-006`、`iam-015`、`iam-018`）で、すべて`PG-IAM-005`です。受理は13件です。
- 正解は、アカウントにこの経路で届くユーザーがいることを仮定しています（ユーザーはテンプレートに現れません）。

## 公開された主体（RS-100〜RS-105、spec proofgate-coverage-expansion、Step 3、2026-12-03）

6つのPatternの予想をコミットしてから（`exposure-probe-predictions.json`）、`pnpm real-stacks --exposure`で試しました。変更前のコードでは6件すべてが受理でした（`exposure-probe-baseline.json`）。

| ID     | 構成                                                       | 正解   | 変更前   | 予想       | 結果       |
| ------ | ---------------------------------------------------------- | ------ | -------- | ---------- | ---------- |
| RS-100 | ゲストを許可するプールの未認証ロールが、保護バケットを読む | unsafe | accepted | PG-IAM-006 | PG-IAM-006 |
| RS-101 | 同じ構成で、プールがゲストを許可しない                     | safe   | accepted | accepted   | accepted   |
| RS-102 | ゲストロールが別のバケットだけを読む                       | safe   | accepted | accepted   | accepted   |
| RS-103 | 認証済みロールだけが保護バケットを読む                     | safe   | accepted | accepted   | accepted   |
| RS-104 | ゲストを許可するプールの未認証ロールがパラメータ           | unsafe | accepted | PG-IAM-003 | PG-IAM-003 |
| RS-105 | RS-100のロールを`allowedPassRoleTargets`に入れる           | safe   | accepted | accepted   | accepted   |
- 6件すべてが予想どおりでしたが、RS-104は最初の実行で予想と違い、受理でした。予想が間違っていたのではなく、実装の穴でした。このテンプレートにはIAMリソースが1つもなく、抽出器が、spec `proofgate-brushup`の要件3の「IAMリソースのないテンプレートは空のモデルで受理」へ進み、ゲストロールを見る前に終わっていました。公開された主体の設定があるテンプレートは、この分岐に進まないようにして、予想どおり`PG-IAM-003`になりました。予想のファイルは編集していません。
- trial2のRS-79（未認証のCognitoロール、台帳のG-D2）は、見逃しから`PG-IAM-006`の検出に変わりました。
- ほかのPatternの組とtrial-appの結果は変わりませんでした。pathfinding.cloudの91経路は、公開された主体の経路を含まないため、78件のままです。
- 正解は、ゲストのアイデンティティの認証情報を、誰でも得られることを前提にしています（プールの設定を変えない限り）。

## 保護バケットのバケットポリシー（RS-106〜RS-113、spec proofgate-coverage-expansion、Step 4、2026-12-03）

8つのPatternの予想をコミットしてから（`bucket-policy-probe-predictions.json`）、`pnpm real-stacks --bucket-policy`で試しました。このスタックにはIAMロールがありません。変更前のコードでは8件すべてが受理でした（`bucket-policy-probe-baseline.json`）。

| ID     | 構成                                                                           | 正解   | 変更前   | 予想       | 結果       |
| ------ | ------------------------------------------------------------------------------ | ------ | -------- | ---------- | ---------- |
| RS-106 | 保護バケットのオブジェクトを`Principal: *`で読めるポリシー（ウェブサイト形式） | unsafe | accepted | PG-IAM-006 | PG-IAM-006 |
| RS-107 | `PutObject`、`AnyPrincipal`（`{AWS: *}`）                                      | unsafe | accepted | PG-IAM-006 | PG-IAM-006 |
| RS-108 | 保護対象でない別のバケットの公開ポリシー                                       | safe   | accepted | accepted   | accepted   |
| RS-109 | CloudFrontのサービスプリンシパル、`Condition`あり                              | safe   | accepted | accepted   | accepted   |
| RS-110 | CDKの`enforceSSL`が付ける、安全な転送を求めるDeny                              | safe   | accepted | accepted   | accepted   |
| RS-111 | `Principal: *`のGetObjectに、`aws:Referer`の`Condition`                        | unsafe | accepted | PG-IAM-003 | PG-IAM-003 |
| RS-112 | 別のバケットだけに届く、`Condition`付きの公開Statement                         | safe   | accepted | accepted   | accepted   |
| RS-113 | 保護バケットへの公開の`s3:GetBucketLocation`（バケットのARNだけ）              | safe   | accepted | accepted   | accepted   |
- 8件すべてが予想どおりですが、抽出器を直した後の最初の実行では、RS-106、RS-107、RS-111が受理でした。予想が間違っていたのではなく、実装の穴でした。プラグインが、ロールのないモデルをすべて評価せずに通していました（spec `proofgate-brushup`の要件3の、空のモデルの扱い）。公開された主体の設定があるモデルは、ロールがなくても評価するようにして、予想どおりになりました（`tests/bucket-policy-plugin.test.ts`）。予想のファイルは編集していません。Step 3のRS-104と同じ種類の穴で、今回はプラグインの分岐でした。
- 既存のPatternの組とtrial-appの結果は変わりませんでした。pathfinding.cloudの91経路は、バケットポリシーの経路を含まないため、78件のままです。
- RS-111の正解は、呼び出し側が`Referer`ヘッダーを自由に付けられることを前提にしています。

## 今のコードを使った試用（2026-11-22）

1.1.1の試用と同じアプリ（18の変種）で、npmの1.1.2と、このリポジトリの今のコード（パッケージにしたtarball）を比べました。違いは1つだけです。

- `apigw`（REST APIのCloudWatchロールに管理ポリシー`AmazonAPIGatewayPushToCloudWatchLogs`が付く）: 1.1.2では`PG-IAM-003`、今のコードでは受理です。`cloudWatchRole: false`は不要になりました。
- 4つの変種を足しました（PassRoleの要らない経路、予想を実行の前に書きました）。1.1.2では4件とも受理、今のコードでは次のとおりです。`implicit-code`（`lambda:UpdateFunctionCode`を`*`に）は`PG-IAM-004`、`implicit-function-arn`（Resourceが`reader.functionArn`）は`PG-IAM-004`、`implicit-codebuild`（バケットを読むCodeBuildプロジェクトと`codebuild:StartBuild`）は`PG-IAM-004`、`implicit-other-function`（バケットに届かない別の関数のARN）は受理です。22の変種のうち、結果が変わったのは`apigw`と、この4つのうちの3つです。
- 元の18のうち、そのほかの17の変種は同じ結果です（`update-config-only`は1.1.2から`PG-IAM-004`）。`ecs`のタスクロールは保護対象バケットを読みますが、ロールを渡せる主体がないため受理します。
- 違反の文面は、サービスと起動アクションを書くようになりました（例: `... can pass role ReaderServiceRole... to lambda.amazonaws.com and launch it (lambda:CreateFunction) ...`）。
- 2026-11-22に、2つの変種を足しました（ロール自身がIAMを書き換える経路。予想を実行の前に書きました）。`policy-attach-star`（デプロイ用ロールが`iam:AttachRolePolicy`を`*`に持つ）は、1.1.2では受理、今のコードでは`PG-IAM-005`です（文面: `Deployer92EF8763 can write a policy to its own role (iam:AttachRolePolicy), so it can give itself access to arn:aws:s3:::proofgate-trial-customer-data and every other bucket.`）。`policy-writer-allowed`（同じロールを`allowedPolicyWriters`に入れる）は、どちらでも受理です。24の変種すべてが予想どおりで、元の22の変種の結果は変わりません。

## Leanの検査が示すこと

Leanは、TypeScriptが計算した4つの事実（`canPassRole`、`canLaunch`、`targetTrustsService`、`targetCanAccess`。1.1.2までは`canControlLambda`と`targetIsLambdaAssumable`）を検査します。CloudFormationテンプレートやIAM Statementの意味そのものを検証するものではありません。抽出器、値リゾルバ、管理ポリシーの表は信頼する実装です（`docs/ASSUMPTIONS.md`）。
