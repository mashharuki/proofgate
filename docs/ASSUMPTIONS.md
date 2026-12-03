# 前提と信頼境界

## 検査するもの

ProofGateは抽出した有限モデルについて、次の4条件を同時に満たすプリンシパルからの経路が存在しないことを検査します。

- 対象ロールへの、対応範囲内の`iam:PassRole`権限がある
- 対応範囲内の起動アクション（ロールを渡せる操作。Lambda、ECS、EC2など、生成した表に載っているもの）の権限がある
- 対象ロールが、その起動サービスを信頼している
- 対象ロールが設定された保護対象S3バケットへ、対応範囲内のアクセス権限を持っている
  - 保護対象バケット内の一部のプレフィックスや単一オブジェクトへのアクセスも、アクセスを持つものとして扱います

もう1つの形（`iam:PassRole`が要らない経路）は、次の3条件です。主体が、ロールで動いている既存のリソース（Lambda関数、CodeBuildプロジェクト、ステートマシン）を変更する表のアクションを、そのリソースに対して持つこと。そのリソースが、テンプレート内のロールで動いていること。そのロールが、保護対象バケットへアクセスできること。

English: the other shape (no `iam:PassRole`) needs three conditions: the principal holds an action of the table that changes an existing role-bearing resource (Lambda function, CodeBuild project, state machine) on that resource; the resource runs as a role of the template; and that role can access a protected bucket.

## 信頼するもの

- CloudFormation ExtractorとAction・Resource Matcherの実装
- TypeScriptからLeanへのGenerator
- バージョン固定済みLeanツールチェーンとLeanカーネル。Leanのコンパイラと、`native_decide`が使うランタイムは、サービス名の部分にワイルドカードのあるアクションのパターンがあるテンプレートの証明書だけで信頼する（証明書ごとに検査方法を出力する）
- TypeScriptで行う入力の正規化（小文字化、地域付きサービスの読み替え、保護バケットARNの正規化。`ProofGate/Spec.lean`の冒頭に列挙）と、`generateLean`がモデルを書くこと
- 規則`EscalatesTo`がIAMの挙動を表すこと。IAMポリシーエンジンの観測58件（`ProofGateChecks/Observations.lean`）で確かめた範囲だけ
- 合成されたCloudFormationテンプレートが予定されるデプロイ内容を表していること
- AWS IAMと各起動サービスが公開仕様どおりに動作すること
- AWS Service Referenceの`iam:PassedToService`の値が正しいこと（起動アクションの表はこの値から生成します）

## 現在の検査対象外

- SCP、Permissions Boundary、Session Policy、Resource Policy、Explicit Denyの評価
- 推移的なロール引き受け、スタック間参照、クロスアカウント参照
- サービス信頼以外の各サービス固有の制約（たとえば、ECSのインフラストラクチャロールのように、渡せてもS3に触れないロール。表は経路を多めに数えます）と`iam:PassedToService` Condition
- `iam:PassRole`を必要としない経路のうち、表にないサービスのもの（Glueの開発エンドポイント、AgentCoreのブラウザー、CloudFormationの`UpdateStack`、CodeDeployなど）。EC2、ECS、SageMaker、App Runner、Batch、Bedrock AgentCoreは、spec `proofgate-coverage-expansion`で加えました（後述）
- IAMユーザーとグループのポリシーの書き換え、カスタマー管理ポリシーの書き換え。ロール自身がIAMを書き換える経路と、ユーザーの資格情報を作る経路（`iam:CreateAccessKey`、`iam:CreateLoginProfile`、`iam:UpdateLoginProfile`）は`PG-IAM-005`で検査します（後述）
- 表にないManaged Policy（`docs/SUPPORTED_IAM.md`の7件だけを読みます）、ポリシー変数、大部分のCloudFormation intrinsic function、権限StatementのIAM Condition
- 検査済みのCDK synthを経由しない変更やデプロイ後のドリフト

Extractorは、未対応の構文を安全とみなさず拒否します。AWSへのデプロイは、意図的にこのリポジトリのデモとテストの対象外にしています。

ResourceにIAMポリシー変数（`${aws:username}`など）を含むStatementは、変数を評価せず`PG-IAM-003`で拒否します。これは以前より多くの入力を拒否する変更です。
名前のないロール（`RoleName`なし）は、不透明な名前`_generated_<LogicalId>`として扱います。ロール名部分にワイルドカードを含む`iam:PassRole`のResourceは、実際の生成名に一致しうるものとして対象にします。実際の生成名がそのPatternに一致しない場合でも指摘が出ます（過剰検出）。生成名の形式はAWSが規定していないため、この読み方は仮定です。

English: a role without `RoleName` is read as the opaque name `_generated_<LogicalId>`. A `iam:PassRole` Resource with a wildcard in the role-name part counts as a possible match, even if the real generated name would not match (over-approximation). AWS does not specify the format of generated names, so this reading is an assumption.

管理ポリシー`AWSLambdaBasicExecutionRole`の内容は、AWSのドキュメント（2026-11-19に確認、v1）のとおりだと仮定します。AWSが新しい既定バージョンを公開すると、この仮定は古くなります。Trust Policyの`Allow`に付いた`Condition`は引き受けられる主体を狭めるだけだと仮定し、無視します（実際より多くの主体が引き受けられるものとして読むため、指摘が増える側です）。

管理ポリシー`AmazonSSMManagedInstanceCore`（v2）、`AWSGlueServiceRole`（v5）、`AWSBackupServiceRolePolicyForBackup`（v30）、`AWSBackupServiceRolePolicyForRestores`（v36）の内容も、AWSのドキュメント（2026-11-22に確認）のとおりだと仮定します。Statementは1つずつ写し、AllowのConditionは写しません（Conditionは許可を狭めるだけなので、外すと指摘が増える側です）。Glueのポリシーは、どのバケットでも、キーに`aws-glue-`を含むオブジェクトへのS3アクションを持つため、このポリシーのロールは保護対象バケットに届くものとして数えます。Backupの復元用ポリシーは`iam:PassRole`と起動アクションを持つため、渡せるロールと起動の組が、`PG-IAM-004`の経路になりえます。

管理ポリシー`AWSLambdaVPCAccessExecutionRole`（v3）と`AmazonAPIGatewayPushToCloudWatchLogs`（v1）も同じ仮定です（2026-11-21に確認）。どちらもS3と`iam:PassRole`に触れないため、経路は作れません。

English: the content of the managed policies `AWSLambdaVPCAccessExecutionRole` (v3) and `AmazonAPIGatewayPushToCloudWatchLogs` (v1, both checked on 2026-11-21) is assumed the same way; neither touches S3 or `iam:PassRole`. The content of the managed policy `AWSLambdaBasicExecutionRole` is assumed to be that of the AWS documentation (checked on 2026-11-19, v1); a new default version published by AWS makes this assumption stale. A `Condition` on an `Allow` trust statement is assumed to only narrow who can assume the role, so it is ignored (the role is read as assumable by more principals, which only adds findings).

CloudFormationは、バケットの`Ref`にバケット名を、`Fn::GetAtt Arn`に`arn:<パーティション>:s3:::<バケット名>`を、ロールの`Ref`にロール名を、`Fn::GetAtt Arn`にロールのARNを返すと仮定します（AWSのCloudFormationテンプレートリファレンス、2026-11-19に確認）。パーティションは`aws`、`aws-cn`、`aws-us-gov`のいずれかだと仮定します（IAMユーザーガイドのARNの形式）。新しいパーティションが加わると、この仮定は古くなります。Allowの中の未知の部分（リージョン、アカウントID、ほかのリソースの物理ID）は`*`として読み、経路を隠さないと仮定します。保護バケットは、同じテンプレートの名前のない`AWS::S3::Bucket`ではないと仮定します。名前のないバケットは不透明な名前で表し、リテラルの保護バケット名とは交わらないものとして読むためです。前回のデプロイで生成された名前を保護バケットとして設定し、そのバケットがテンプレートでは名前のないままの場合、経路を見逃します。この場合は、テンプレートでバケットに`BucketName`を付けてください。

English: CloudFormation is assumed to return the documented values for `Ref` and `Fn::GetAtt Arn` of buckets and roles (CloudFormation template reference, checked 2026-11-19). The partition is assumed to be one of `aws`, `aws-cn`, `aws-us-gov` (IAM User Guide, ARN format); a new partition makes this stale. Unknown parts of an `Allow` (region, account id, physical IDs of other resources) are read as `*`, which cannot hide a path. The protected bucket is assumed not to be an unnamed `AWS::S3::Bucket` of the same template: an unnamed bucket is read as an opaque name that does not meet a literal protected name. If the protected ARN was copied from the generated name of an earlier deployment and the template still gives the bucket no `BucketName`, a path is missed. Give such a bucket a `BucketName`.

`lambda:UpdateFunctionConfiguration`だけでも、既存の関数を渡したロールで動かせるとみなします。根拠は、AWSのドキュメント（2026-11-21にAWS MCP Serverで確認）です。この操作は、実行ロール（`Role`）、レイヤー（`Layers`）、コンテナイメージの起動コマンド（`ImageConfig`の`EntryPoint`と`Command`）を変えられます。コンテナイメージの関数は、設定の更新だけで任意のコマンドを動かせます。zip形式の関数でレイヤーを付けるには、呼び出す側のポリシーに`lambda:GetLayerVersion`が必要です（同じアカウントのレイヤー。ほかのアカウントのレイヤーは、持ち主がresource-based policyで許可します）。ProofGateは`GetLayerVersion`を検査しないため、zip形式の関数で、この権限がない場合は、実際より多く経路を報告します（過剰検出の側です）。

English: `lambda:UpdateFunctionConfiguration` alone is assumed to let a principal run an existing function as the passed role. Basis (AWS documentation, read through the AWS MCP Server on 2026-11-21): the operation can change the execution role (`Role`), the layers (`Layers`), and, for a container-image function, the entry point and command (`ImageConfig`). A container-image function can therefore run any command after a configuration update alone. For a zip function, attaching a layer needs `lambda:GetLayerVersion` in the caller's policy (for a layer of the same account; for another account the owner grants it in a resource-based policy). ProofGate does not check `GetLayerVersion`, so for a zip function without that permission it reports more paths than exist (over-approximation).

AWSのアクションに関する3つの表（S3の`object`リソースを取るアクション、バケットの権限を変えるアクション、`iam:PassRole`を伴う起動アクションと渡し先のサービス）は、AWS Service Reference（`https://servicereference.us-east-1.amazonaws.com/`）から`scripts/sync-service-reference.mjs`で生成し、`packages/core/src/aws-tables.generated.ts`としてコミットします（2026-11-21のスナップショット）。ProofGateは、このデータが正確で、その日付の時点で網羅的だと仮定します。その後にAWSが追加したアクションは表にありません。表の生成は開発時だけで、テストにも、利用者の`cdk synth`にも、ネットワークは使いません。渡し先のサービスがデータに書かれていない23個のアクションは、どのサービスにも渡せるものとして読みます（過剰検出の側です）。起動アクションは、`iam:PassRole`を伴うAPI操作が認可する、書き込みか権限管理のアクションに限ります（2026-11-21の検証で、読み取りのアクションが混ざっていた最初の規則を改めました）。この表と、S3のアクションの表は、AWS MCP Serverで、S3のユーザーガイド、IAM、Access Analyzerの情報と照らして確かめました（`.kiro/specs/proofgate-brushup/data-verification.md`）。`s3:PutReplicationConfiguration`だけでは複製は始まりません。複製用のロールを渡す権限も要るため、このActionをバケットへのアクセスとして数えるのは、推移的な経路を含めて読む、保守的な読み方です。

English: three tables of AWS actions (the S3 actions that take the `object` resource, the bucket actions that change permissions, and the launch actions that come with `iam:PassRole` with the service that receives the role) are generated from the AWS Service Reference (`https://servicereference.us-east-1.amazonaws.com/`) by `scripts/sync-service-reference.mjs` and committed as `packages/core/src/aws-tables.generated.ts` (snapshot of 2026-11-21). ProofGate assumes that the data is accurate and complete on that date. Actions that AWS adds later are not in the tables. The generation is a dev-time step; neither the tests nor a user's `cdk synth` use the network. The 23 actions whose data does not name a receiving service are read as passing the role to any service (over-approximation). Launch actions are limited to the write or permission-management actions that a PassRole-bearing operation authorizes (a first rule that also took read actions was corrected on 2026-11-21). Both tables were checked with the AWS MCP Server against the S3 User Guide, IAM, and IAM Access Analyzer (`.kiro/specs/proofgate-brushup/data-verification.md`). `s3:PutReplicationConfiguration` alone does not start a replication: the caller also needs `iam:PassRole` for a replication role, so counting it as access to the bucket is a conservative, transitive reading.
バケットに対するActionのうち、複製（`PutReplicationConfiguration`）とライフサイクル（`PutLifecycleConfiguration`）は、AWSの「Permissions management」の分類には入っていませんが、データの複製と消失につながるため、判断として数えます。この2つを数えたくない場合は、生成スクリプトではなく、評価器とオラクルの規則を見直す必要があります。

English: of the bucket actions, replication (`PutReplicationConfiguration`) and lifecycle (`PutLifecycleConfiguration`) are not in the AWS "Permissions management" class; they count by judgment because they can copy or remove every object.

IAMリソースのないテンプレートの受理（要件3）は、テンプレートに現れるものだけを根拠にします。CDKがProofGateへ渡すテンプレートの外にあるロール（ネストされたスタックの子テンプレート、`Transform`が作るロール）は検査できないため、それらを含むテンプレートは受理せずに拒否します。ProofGateは、CDKが渡したテンプレートが、デプロイされるものと一致すると仮定します（従来と同じ前提です）。

English: accepting a template without IAM resources rests only on what the template shows. Roles outside the templates that CDK passes (the child template of a nested stack, roles created by a `Transform`) cannot be checked, so a template that contains them is rejected, not accepted. As before, ProofGate assumes that the templates that CDK passes are what is deployed.

## PassRoleの要らない経路の表（spec proofgate-implicit-role-paths）

表のアクションは、リソースを変更できるだけで、新しいコードが動くことを要求しません。動かすのは、呼び出し、トリガー、`StartExecution`、スケジュールなど、別の操作です。その操作は要求しないため、指摘は多めになります（過大判定）。Lambdaのコード署名は、見えません。アクションに付いたCondition（たとえば`buildspecOverride`を禁じる条件）は、今までどおり`PG-IAM-003`で拒否します。名前のないリソースの`Resource`は、名前の部分にワイルドカードがあれば、実際の生成名に一致しうるものとして数えます（過大判定）。`allowedPassRoleTargets`に挙げたロールは、PassRoleの要らない経路も許可したものとして扱います（利用者の決定、2026-11-22）。CloudFormationのスタックロールは、テンプレートから見えないため、対象外です。ECS、SSM、Glue、SageMakerなど、ほかのサービスは、ドキュメントで確認できたものから表に足します。

English: an action of the table only has to be able to change the resource; running the new code (an invoke, a trigger, `StartExecution`, a schedule) is not required, so findings are too many. Lambda code signing is not visible. A `Condition` on the statement stays rejected with `PG-IAM-003`. For an unnamed resource a wildcard in the name part of the Resource counts. A role in `allowedPassRoleTargets` also allows the paths without `iam:PassRole` (the user's decision of 2026-11-22). CloudFormation stack roles are not visible in a template and are out of scope. More services are added to the table after their documentation is read.

## ほかのサービスの、PassRoleの要らない経路（spec proofgate-coverage-expansion, Step 1）

次の読み方は、どれも指摘を増やす側です。`ssm:SendCommand`と`ssm:StartSession`は、インスタンスのリソースだけを見て、ドキュメントのリソースとSSM Agentの有無は見ません。`ec2:ModifyInstanceAttribute`は、インスタンスの停止と起動を要求せず、ユーザーデータが起動のたびに動く形（WindowsのEC2Launch、Linuxのcloud-init）を仮定します。`ec2-instance-connect:SendSSHPublicKey`は、ネットワークの到達性とInstance Connectのパッケージを見ません。`ec2:CreateLaunchTemplateVersion`は、`ec2:ModifyLaunchTemplate`と、新しい版でインスタンスが起動することを要求しません。`ecs:ExecuteCommand`は、`enableExecuteCommand`、タスクロールの`ssmmessages`の権限、クラスターのリソースを要求しません。`sagemaker:UpdateNotebookInstance`は、ライフサイクル設定の作成と、停止と起動を要求しません。`batch:SubmitJob`は、ジョブキューのリソースを要求せず、リビジョンをコロンのない任意の文字列として読みます（実際は数字です。アカウントが`*`のジョブキューのパターンも数えます）。`bedrock-agentcore:InvokeAgentRuntimeCommand`のコマンドが実行ロールで動くことは、2つのドキュメントの記述から導いたもので、1文では書かれていません。ECSのタスク、AgentCoreのランタイムとコードインタープリターのARNの名前の部分は、どの名前でもありうるものとして読みます。この8つの型への`Ref`と`Fn::GetAtt`は`*`と読むため、1つのインスタンスに向けた権限も、テンプレートのすべてのインスタンスに数えます。
English: every reading below only adds findings. `ssm:SendCommand` and `ssm:StartSession` look at the instance resource only, not the document or the SSM Agent. `ec2:ModifyInstanceAttribute` does not require a stop and start, and assumes user data that runs on every boot. `SendSSHPublicKey` ignores network reachability. `CreateLaunchTemplateVersion` does not require `ModifyLaunchTemplate` or a launch from the new version. `ecs:ExecuteCommand` does not require `enableExecuteCommand`, the `ssmmessages` permissions, or the cluster resource. `UpdateNotebookInstance` does not require creating a lifecycle configuration or a restart. `batch:SubmitJob` does not require the job queue and reads the revision as any run without a colon. That `InvokeAgentRuntimeCommand` runs as the execution role is inferred from two statements of the documentation. Names of ECS tasks and AgentCore resources may be any name. `Ref` and `Fn::GetAtt` of the eight types read as `*`, so a statement for one instance counts for every instance of the template.

## IAMを書き換える経路の表（spec proofgate-self-escalation）

`PG-IAM-005`は、IAMを書き換えた後に何ができるかを調べません。自分への付与と作成して付与は、任意のポリシーを付けられるものとして、どの保護対象バケットにも届くと読みます（過大判定）。管理者ロール（`Action: "*"`）、意図してIAMを書き換えるパイプラインのロールは指摘されます。そのようなロールは`allowedPolicyWriters`に入れるか、`Resource`をバケットに届かないロールのARNに絞ってください。作成して付与は、2つの`Resource`が交わるかだけを見ます。作ったロールを使えるか（信頼ポリシー、`iam:PassRole`、`sts:AssumeRole`）は見ません。乗っ取りは、信頼ポリシーを書き換えた後に`sts:AssumeRole`できると仮定します。`iam:PermissionsBoundary`などの`Condition`で付与を制限したStatementは、`PG-IAM-003`で拒否します（条件を読まないため、受理はしません）。IAMユーザー、グループ、アクセスキー（`iam:CreateAccessKey`）、カスタマー管理ポリシーの版（`iam:CreatePolicyVersion`）、ロールの連鎖（別のロールを引き受けてから書き換える経路）、テンプレートの外の主体によるデプロイ後の変更は、モデルの外です。
English: `PG-IAM-005` does not check what happens after the IAM write. A self-grant and a creation grant are read as able to attach any policy, so they reach every protected bucket (over-approximation). Administrator roles and pipeline roles that write IAM on purpose are reported; list them in `allowedPolicyWriters` or scope the Resource to roles that cannot reach the bucket. A creation grant only checks that the two Resources intersect; whether the created role can be used is not checked. A take-over assumes that `sts:AssumeRole` works after the trust policy is rewritten. A statement whose grant is limited by a `Condition` (for example `iam:PermissionsBoundary`) is rejected with `PG-IAM-003`. Users, groups, access keys, customer managed policy versions, role chains, and changes after deployment by an actor outside the template are outside the model.

## ユーザーの資格情報を作る経路（spec proofgate-coverage-expansion, Step 2）

ユーザーはテンプレートに現れないため、`iam:CreateAccessKey`などで資格情報を作れる主体は、そのユーザーがどのバケットにも届くものとして指摘します（過大判定）。アカウントにどんなユーザーがいるか、そのユーザーが何を許されているかは見ません。ユーザーの`Path`にコロンを使えることと、`Resource`パターンの`*`がコロンを表せることから、ロールのARNを指すパターン（アカウントが`*`）でも、あるユーザーのARNに一致します。`UserName`を省略した呼び出し（呼び出し元自身のキー）は、`Resource`がロールを指しているため、このモデルでは対象外です。`allowedPolicyWriters`に入れたロールは、この形も許可されます。ユーザーとグループのポリシーを書き換えるアクションは、ロールが得るものがないため、表に入れていません。
English: users are not in the template, so a role that can create credentials with `iam:CreateAccessKey` and similar actions is reported as if the user reached every bucket (over-approximation); the users of the account and their permissions are not read. Because a user `Path` may hold a colon and a `*` of a `Resource` pattern may stand for a colon, even a pattern for role ARNs with account `*` matches the ARN of some user. A call without `UserName` (the caller's own keys) is not modeled: the Resource names a role. A role in `allowedPolicyWriters` is allowed this shape too. Actions that rewrite the policy of a user or group are not in the table: a role gains nothing from them.

## 公開された主体の経路（spec proofgate-coverage-expansion, Step 3）

ゲストロールの信頼ポリシー（`Federated`プリンシパルとその`Condition`）は読まず、プールがロールを引き受けられるものとして読みます（指摘が増える側です）。実際には、信頼ポリシーが別のプールにだけ許していれば、このロールはゲストに使えません。プールがゲストを許可するかを読めないとき、プールがテンプレートの外にあるときも、許可するものとして読みます。ロールが届く範囲は、ロールのStatementだけを見ます（SCP、権限境界、セッションポリシー、リソースポリシーは見ません）。認証済みのロールは、サインインした利用者だけが使うため、この規則の対象外です（ほかのIDプロバイダー、`sub`の条件のないOIDCの信頼なども、台帳に残しています）。Leanが検査するのは、TypeScriptが計算した3つのBooleanの論理積です。
English: the trust policy of the guest role (a `Federated` principal and its `Condition`) is not read; the role is read as assumable by the pool (more findings). A guest role whose trust policy names only another pool is in fact unusable by guests. A pool whose guest setting cannot be read, and a pool outside the template, are read as allowing guests. What the role reaches comes from its statements only (no SCPs, permissions boundaries, session policies, or resource policies). The authenticated role is not covered (a sign-in is needed); other identity providers and an OIDC trust without a `sub` condition stay in the ledger. Lean checks the conjunction of three Booleans that TypeScript computes.

### 保護バケットのバケットポリシー（spec proofgate-coverage-expansion, Step 4）

公開されたStatementの`Condition`は評価しません。`Condition`のあるStatementが保護バケットに届くときは、条件が実際に公開を止めるかを判断できないため、拒否します（受理も指摘もしません）。Block Public Access、アクセスポイント、ACL、CloudFrontなどの前段は読まず、公開Statementは、それらが実際に公開を止めていても指摘します（過大判定）。`Principal: {"AWS": "*"}`は、サインインした任意のAWSプリンシパルも含み、匿名の呼び出しと同じに読みます（S3とIAMのユーザーガイドが、匿名の利用者にとっては同じと述べています）。名前のあるプリンシパルへの`Allow`（別アカウントのルートなど）は、この規則の対象外です。Denyは無視します。同じバケットにある公開Allowを、Denyが打ち消していても、指摘します（過大判定）。
English: the `Condition` of a public statement is not evaluated; a conditional statement that reaches a protected bucket is rejected, because ProofGate cannot tell whether the condition really stops the public access (it is neither accepted nor reported). Block Public Access, access points, ACLs, and a CloudFront distribution in front of the bucket are not read, so a public statement is reported even if one of them stops the access (over-approximation). `Principal: {"AWS": "*"}` also covers every signed-in AWS principal and is read like an anonymous caller (the S3 and IAM guides say they are equivalent for anonymous callers). An `Allow` for a named principal (another account's root, for example) is not covered. `Deny` is ignored, so a public `Allow` that a `Deny` on the same bucket cancels is still reported (over-approximation).

## 起動アクションの表（spec proofgate-brushup, Step 5）

起動アクションの表は、AWS Service Referenceの`iam:PassedToService`の値をそのまま信頼します。`iam:PassRole`を認可に含む操作の書き込みと権限管理のアクションを、すべて起動アクションとみなします。中には、ロールを渡してもコードを動かせない操作もあり、指摘が多めになります。値のない23件は、どのサービスにも渡せるものとして読みます（2026-11-21にユーザーが承認）。`iam:*`は、表の`iam:AddRoleToInstanceProfile`（EC2）に一致するため、EC2の起動アクションとして数えます。

English: the launch table trusts the `iam:PassedToService` values of the AWS Service Reference and counts every write or permission-management action of an operation that authorizes `iam:PassRole`. Some of them cannot run code with the role, so findings can be too many. The 23 entries without a value count for any service (approved by the user on 2026-11-21). `iam:*` matches `iam:AddRoleToInstanceProfile` (EC2) and so counts as an EC2 launch action.
