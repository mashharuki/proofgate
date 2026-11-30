# 導入ガイドと対応範囲

README から移した、くわしい導入の手順と、対応範囲です。内容は移しただけで、変えていません。最初に試すなら[ProofGateをはじめる](GETTING_STARTED.md)（[English](GETTING_STARTED.en.md)）です。

## 導入ガイド

試用アプリ（[`examples/trial-app`](../examples/trial-app/README.md)）と、1.3.2で確かめた手順と注意点です。くわしい手順は[ProofGateをはじめる](GETTING_STARTED.md)にあります。

1. **すべてのスタックが検査されます。** プラグインは、アプリの中のすべてのスタックのテンプレートを読みます。保護対象バケットの設定は、すべてのスタックで共通です。
2. **保護対象バケットには、固定の名前とリテラルのARNを使います。** `protectedBucketArns`には`arn:aws:s3:::my-data`のような文字列を書きます。`bucket.bucketArn`はトークンなので使えません。バケットに`bucketName`を付けてください。名前のないバケットは、リテラルの保護対象バケットとは一致しないものとして読みます（`docs/ASSUMPTIONS.md`）。
3. **普段の`cdk synth`と`cdk deploy`に影響させないために、環境変数で登録します。**

   ```ts
   if (process.env.PROOFGATE === "1") {
     Validations.of(app).addPlugins(
       new ProofGateValidator({ protectedBucketArns: ["arn:aws:s3:::my-data"] }),
     );
   }
   ```

   `PROOFGATE=1 npx cdk synth`で検査します。違反があると終了コード1です。
4. **Leanが必要です。** `elan`でLean 4とLakeを入れてください。初回の検査で、同梱のLeanプロジェクトをビルドします。
5. **よくある`PG-IAM-003`と直し方**
   - 表にない管理ポリシー（`AdministratorAccess`など）: ProofGateが読む管理ポリシーは、`AWSLambdaBasicExecutionRole`、`AWSLambdaVPCAccessExecutionRole`、`AmazonAPIGatewayPushToCloudWatchLogs`、`AmazonSSMManagedInstanceCore`、`AWSGlueServiceRole`、`AWSBackupServiceRolePolicyForBackup`、`AWSBackupServiceRolePolicyForRestores`の7件だけです。ほかの管理ポリシーは、インラインポリシーに書き直すか、そのロールを別のアプリに分けてください。1.1.2では、API Gatewayの`RestApi`が作るCloudWatchロールの管理ポリシーを読めなかったため、`cloudWatchRole: false`が必要でした。今のコードでは不要です。
   - `Resource`のパラメータ（`CfnParameter`）や`Fn::ImportValue`（スタックをまたぐ参照）: 値が分からないため読みません。リテラルか、同じスタックのリソースへの参照にしてください。
   - `Resource`のIAMポリシー変数（`${aws:username}`など）: 変数を使わない書き方にしてください。
   - 渡せて保護対象バケットに届くロールが、ProofGateの表にないサービスを信頼している: そのサービスがロールでコードを動かすかどうかを判断できないため拒否します。ロールを渡せないようにするか、バケットへのアクセスを外してください。
6. **IAMリソースのないテンプレートは受理します。** 検査するプリンシパルがないからで、「安全と証明した」という意味ではありません。ネストしたスタック、`Transform`、`AWS::Serverless::`のリソースを含むテンプレートは拒否します。
7. **モデルの外にあるもの**: SCP、Permissions Boundary、リソースポリシー、Explicit Deny、条件（`iam:PassedToService`など）、スタックやアカウントをまたぐ参照（デプロイ用のロールと、渡せるロールが別のスタックにあると、ProofGateは経路を見ません。同じスタックに置いてください）、Lambda、CodeBuild、Step Functions以外のサービスでの`iam:PassRole`の要らない経路、IAMユーザーとグループ、ロールの連鎖、デプロイ後のドリフトです。詳しくは[前提・信頼境界](ASSUMPTIONS.md)を見てください。
8. **PassRoleの要らない経路の直し方。** 保護対象バケットを読めるロールで動いているLambda関数、CodeBuildプロジェクト、ステートマシンを、主体が変更できると`PG-IAM-004`になります（文面は「`X` can change `Y` (`<action>`), which runs as `Z`」）。変更の権限を外すか、`Resource`をバケットに届かないリソースのARNに絞るか、ロールからバケットへのアクセスを外してください。チームが承知しているロールなら、`allowedPassRoleTargets`にそのロールの論理IDを入れると、この経路も許可します。関数のロールが`Fn::ImportValue`やパラメータで、テンプレートから特定できないときは、その関数を変更できる主体がいる場合に`PG-IAM-003`になります。関数のロールは、同じテンプレートのロールを`Fn::GetAtt`で参照してください。CDKの`Function`、`Project`、`StateMachine`を普通に使えば、そうなります。
9. **IAMを書き換えるロールの直し方（`PG-IAM-005`）。** 文面は「`X` can write a policy to its own role (`iam:AttachRolePolicy`), so it can give itself access to ...」のようになります。`iam:PutRolePolicy`、`iam:AttachRolePolicy`、`iam:UpdateAssumeRolePolicy`、`iam:CreateRole`の権限を外すか、`Resource`をバケットに届かないロールのARNに絞ってください。`Action: "*"`の管理者ロールも指摘されます。管理者ロールは、検査するアプリとは別に置くことをおすすめします。ID管理のパイプラインのように、意図してIAMを書き換えるロールなら、その論理IDを`allowedPolicyWriters`に入れます。

   ```ts
   new ProofGateValidator({
     protectedBucketArns: ["arn:aws:s3:::my-data"],
     allowedPolicyWriters: [stack.getLogicalId(pipelineRole.node.defaultChild as CfnRole)],
   });
   ```

   `allowedPassRoleTargets`とは別の項目です。`iam:PermissionsBoundary`などの`Condition`で付与を制限したStatementは、`PG-IAM-003`になります。
10. **`Validations.of(app).acknowledge`で`ProofGate::PG-IAM-004`や`ProofGate::PG-IAM-005`を認めると、そのsynthは成功します。** 本当に例外にする場合だけ使ってください。

English: an adoption guide checked with the trial app. A path without `iam:PassRole` is reported too: a principal that can change an existing Lambda function, CodeBuild project, or state machine that runs as a role reaching the protected bucket; fix it by removing the permission, scoping the `Resource` to resources whose role cannot reach the bucket, or listing the role in `allowedPassRoleTargets`. A role that can change IAM itself (`iam:PutRolePolicy` or `iam:AttachRolePolicy` on its own role, `iam:UpdateAssumeRolePolicy` on a role that reaches the bucket, `iam:CreateRole` with a grant) is reported as `PG-IAM-005`, administrator roles included; remove or scope the permission, keep administrator roles out of the checked app, or list a role that writes IAM on purpose in `allowedPolicyWriters` (separate from `allowedPassRoleTargets`). Every stack is checked; the protected bucket needs a fixed name and a literal ARN; register the plugin only when `PROOFGATE=1`; install Lean with `elan`. Common `PG-IAM-003` causes: a managed policy outside the seven that are read, a parameter or `Fn::ImportValue` in a `Resource`, an IAM policy variable, and a passable, bucket-reaching role that trusts a service ProofGate does not know. A template without IAM resources is accepted because there is no principal to check, not because it was proved safe. SCPs, permissions boundaries, resource policies, explicit deny, conditions, cross-stack references, paths without `iam:PassRole` through services other than Lambda, CodeBuild, and Step Functions, IAM users and groups, role chains, and drift are outside the model. An acknowledgement of `ProofGate::PG-IAM-004` or `ProofGate::PG-IAM-005` makes the synth succeed.

## 現在の対応範囲

ProofGateは完全なIAM評価器ではありません。テンプレート内の`AWS::IAM::Role`、インラインポリシー、ロールに付けた`AWS::IAM::Policy`、表にある7件の管理ポリシー、`AWS::IAM::InstanceProfile`を読みます。`Resource`は、リテラル、`Fn::Join`、`Fn::Sub`、`Fn::Select`（リテラルの配列と`Fn::Split`）、疑似パラメータ、同じテンプレートのバケット、ロール、Lambda関数、CodeBuildプロジェクト、ステートマシンへの`Ref`と`Fn::GetAtt`を読みます。それ以外は`PG-IAM-003`で拒否します。デプロイ制御として使用する前に、[対応するIAM構文](SUPPORTED_IAM.md)と[前提・信頼境界](ASSUMPTIONS.md)を確認してください。

実際のCDKコードに近い構成での結果は、標本です。ほかのプロジェクトで同じ結果になるとは限りません。結果の表は[実スタックでの試験結果](REAL_STACKS.md)にあります。
ロールで動くリソース（Lambda関数、CodeBuildプロジェクト、ステートマシン）を主体が変更できる経路は、`iam:PassRole`がなくても検査します。ロールが自分でIAMを書き換えられる構成は`PG-IAM-005`です（`docs/SUPPORTED_IAM.md`）。IAMリソースを含まないテンプレート（ロールのないスタック）は、検査するプリンシパルがないため受理します。「証明済み」という意味ではありません（`docs/SUPPORTED_IAM.md`）。S3アクセスは、保護対象バケット内の一部（プレフィックスや単一オブジェクト）へのアクセスも検出します。オブジェクトの過去の版の読み取りと削除、ACLの変更、複製といったAction（44個）に加えて、バケットポリシーやACLを変えられるAction、複製とライフサイクルの設定も数えます（`docs/SUPPORTED_IAM.md`）。`Resource`にIAMポリシー変数（`${aws:username}`など）を含むStatementは評価せず、`PG-IAM-003`で拒否します。
