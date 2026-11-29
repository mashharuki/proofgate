# ProofGate をはじめる（日本語）

英語版: [GETTING_STARTED.en.md](GETTING_STARTED.en.md)。コマンドと端末の出力は、どちらの版でも同じです（出力は英語のままです）。

ProofGate は、`cdk synth` の中で動く検査です。AWS CDK が生成した CloudFormation を読み、ある主体が別のロールを通って保護対象の S3 バケットに届けるとき（たとえば、ロールを新しい Lambda 関数に渡すとき）に、合成を止めます。IAM の事実の有限モデルを、スタックを受け入れる前に Lean 4 で検査します。

このページでは、1つのスタックで ProofGate を確かめます。スタックは普通に合成できます。ProofGate はそれを拒否します。権限を1つ外すと、同じスタックを ProofGate が受け入れます。

**バージョン。** npm の `@proofgate-cdk/cdk-plugin` 1.3.2（2026-11-29 公開）です。リポジトリの `main` は同じコードで、CDK のレポートには `pluginVersion: "1.3.2"` と出ます。1.3.2 は、CDK が `EcsRunTask` で書く `Fn::Select` を読めるようにしました（それまでは、そのスタック全体が `PG-IAM-003` でした）。1.3.1 は、Lean の実行に時間制限を付け、`iam:PassRole` で互いに渡せるロールが多いスタックを `native_decide` で検査します。1.3.0 は、`iam:PassRole` の形の指摘を Lean が自分で計算します（第7節）。判定は 1.2.1 と同じです。1.2.1 は、1.2.0 の見逃しを直しました。`iam:PassRole` の Resource が文字列 `:role/` を含まないとき（たとえば `arn:aws:iam::123456789012:*`）、それを数えていませんでした（CHANGELOG を参照）。

**試す方法は3つあります。**

1. ブラウザで、GitHub Codespace を使う（第0節）。何もインストールしません。
2. 自分のマシンで試す（第1節から第5節）。
3. 何も実行せずに見る。このリポジトリの CI は、実行のたびに4つの手順を流します。Actions タブで、最新の「CI」ワークフローの実行を開き、ジョブ「Demo with the published npm version」（`main` の場合）か、「Validate and package」のステップ「Demo on one stack」を見てください。

**AWS アカウントは使いません。** デプロイはせず、認証情報も読みません。以下はすべて、ローカルの `cdk synth` です。

## 0. GitHub Codespace で試す

1. GitHub にサインインし、https://github.com/mashharuki/proofgate を開いて、**Code**、**Codespaces**、**Create codespace on main** を選びます。
2. セットアップが終わるまで待ちます（計測では、GitHub がコンテナを作った後で、セットアップのスクリプトに約3.5分かかりました）。Node.js、pnpm、elan を入れ、リポジトリと Lean のプロジェクトをビルドし、`~/proofgate-npm-demo` を用意します。これは、デモのスタックのコピーで、このリポジトリと同じバージョン（1.3.2）を npm から入れます。最後に `Ready.` と各段階の時間を出します（`/tmp/proofgate-setup-times.txt` にもあります）。
3. 端末で、公開版に対して4つの手順を流します。

   ```bash
   node scripts/demo-fix.mjs --app-dir ~/proofgate-npm-demo
   ```

   または、リポジトリの中で第4節を手で進めます（ワークスペースの同じコードを使います）。
4. バージョンを確かめます。デモの手順2は、`ProofGate version in the CDK report: 1.3.2` と出力します。別のバージョンが出たら、その Codespace は `main` より古いものです。セットアップのスクリプトは、Codespace を作ったときに1回だけ動き、後で開き直した Codespace は、そのときのコピーを持ち続けます。新しい Codespace を作るか、古いものを更新してください。

   ```bash
   git pull && bash .devcontainer/post-create.sh
   ```

費用: GitHub Free の個人アカウントには、1か月あたり、Codespaces の計算 120 コア時間と、ストレージ 15 GB-月が含まれます。この Codespace は 2 コアのマシンを使います（1時間で 2 コア時間）。使用量は、Codespace を作ったアカウントにかかります。支払い方法がなければ、上限に達したとき、課金せずに GitHub が利用を止めます（GitHub Docs「GitHub Codespaces billing」、2026-11-23 に確認）。終わったら Codespace を削除してください。

## 1. ツール

| ツール                          | バージョン                                                                       | 確認方法         |
| ------------------------------- | -------------------------------------------------------------------------------- | ---------------- |
| Node.js                         | 26 以上（リポジトリは `.nvmrc` で 26.13.1 に固定）                               | `node --version` |
| pnpm                            | 11.24.0（`packageManager` の項目）                                               | `pnpm --version` |
| elan（Lean 4 と Lake を入れる） | 何でもよい。固定されたツールチェーン `leanprover/lean4:v4.31.0` は elan が入れる | `elan --version` |
| git                             | 何でもよい                                                                       | `git --version`  |

Node.js 26 には Corepack が入っていないので、pnpm は npm で入れます。

```bash
npm install -g pnpm@11.24.0
```
elan は https://github.com/leanprover/elan から入れます（macOS と Linux では、`curl https://elan.lean-lang.org/elan-init.sh -sSf | sh -s -- -y --default-toolchain none` を実行し、新しいシェルを開きます）。

## 2. セットアップ

```bash
git clone https://github.com/mashharuki/proofgate.git
cd proofgate
pnpm install
pnpm build
pnpm lean:build
```
どのコマンドも、終了コード 0 で終わるはずです。`pnpm lean:build` は、初回に Lean のツールチェーンをダウンロードするため、ほかの手順より時間がかかります。

## 3. スタック

`examples/vulnerable-app/src/app.ts` は、2つのロールを持つ、普通の CDK アプリです。

- `ProtectedDataRole` は、Lambda が使え、保護対象のバケット `proofgate-protected-data` のオブジェクトを読み書きできます。
- `DeveloperRole` は、`ProtectedDataRole` をサービスに渡せ（`iam:PassRole`）、Lambda 関数を作れます（`lambda:CreateFunction`、対象は `*`）。

どの Statement も、単独で見ると妥当です。2つが合わさると、開発者ロールは、データ用ロールとして動く関数を作れます。つまり、顧客のデータを読めます。

## 4. 実行する: 合成、拒否、修正、通過

### 手順1. 通常の合成

```bash
pnpm --filter @proofgate-cdk/vulnerable-app synth
```
期待する結果: 終了コード 0。CDK は何も問題を見つけません。（CDK が `85 feature flags are not configured` と出すことがあります。これは CDK 自身の通知です。）

### 手順2. ProofGate を有効にした合成

```bash
pnpm --filter @proofgate-cdk/vulnerable-app synth:proofgate
```
期待する結果: 終了コード 1 と、次の出力です（pnpm が、最初にコマンドの行を、最後に `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL ... Exit status 1` の行を足します）。

```
ProofGate is on: protected bucket arn:aws:s3:::proofgate-protected-data
file:/.../proofgate/examples/vulnerable-app/dist/app.js:23:1
ERROR DeveloperRole58EC5A58 can pass role ProtectedDataRoleCDFF69BA to lambda.amazonaws.com and launch it (lambda:CreateFunction); ProtectedDataRoleCDFF69BA trusts lambda.amazonaws.com and can access protected bucket arn:aws:s3:::proofgate-protected-data. (ProofGate)
   VulnerableAppStack/DeveloperRole/Resource (DeveloperRole58EC5A58) aws-cdk-lib.aws_iam.CfnRole
   Suggested fix: Remove iam:PassRole or the launch action from DeveloperRole58EC5A58, remove the service from the trust policy of ProtectedDataRoleCDFF69BA, or prevent that role from accessing the protected bucket.
   Acknowledge with 'ProofGate::PG-IAM-004'
Synthesis finished with errors
```
（`ProofGate: Lean certificate for ... checked by the Lean kernel (decide +kernel)` という行が、標準エラーに出ることがあります。Lean の証明書をどの方法で検査したかを示す行です。）

読み方:

- **誰が:** `DeveloperRole`（Logical ID にはハッシュが付いて、`DeveloperRole58EC5A58` になります）。
- **どのデータに、どうやって:** `ProtectedDataRole` を Lambda に渡して関数を作れます。そのロールは `arn:aws:s3:::proofgate-protected-data` に届きます。
- **何を変えるか:** 「Suggested fix」の3つの変更のうち1つです。ルールは `PG-IAM-004` です。
- `file:` の行は、`DeveloperRole` を作っているコンパイル後の JavaScript を指します。変更する TypeScript の行ではありません。
- 関係する Policy Statement を含む全体のレポートは、`examples/vulnerable-app/cdk.out/validation-report.json` にあります。
- 最初の行は、サンプルのアプリが出します。検査が通ったときでも、検査が動いていることが分かるようにするためです。CDK 自身は、通ったプラグインについて何も出力しません。

### 手順3. スタックを直す

`examples/vulnerable-app/src/app.ts` を開き、`iam:PassRole` の Statement（コメントと、その後の7行）を削除します。

```diff
-// 条件1: 保護データ用ロールをLambdaへ渡せます。
-developer.addToPolicy(
-  new PolicyStatement({
-    effect: Effect.ALLOW,
-    actions: ["iam:PassRole"],
-    resources: ["arn:aws:iam::*:role/proofgate-protected-data-role"],
-  }),
-);
```
同じ差分は `examples/vulnerable-app/fix.patch` にあります。

### 手順4. もう一度、ProofGate を有効にして合成する

```bash
pnpm --filter @proofgate-cdk/vulnerable-app build
pnpm --filter @proofgate-cdk/vulnerable-app synth:proofgate
```
期待する結果: 終了コード 0。`ProofGate is on: protected bucket arn:aws:s3:::proofgate-protected-data` の行が出て、エラーはありません。開発者ロールは、Lambda 関数を作れるままです。ProofGate は、広い権限そのものは拒否しません。保護対象のバケットへの経路を拒否します。

終わったら、ファイルを元に戻します。

```bash
git checkout examples/vulnerable-app/src/app.ts
pnpm --filter @proofgate-cdk/vulnerable-app build
```

### 4つの手順を1つのコマンドで

```bash
pnpm demo:fix
```
手順1から4を同じスタックで流します。`fix.patch` は、一時ディレクトリのコピーに当て、各終了コードを確かめます。リポジトリのファイルは1つも変えません。このリポジトリは、ビルドのたびに同じコマンドを CI で流し、そのログに4つの手順が出ます。

### 自分のマシンで、npm のパッケージを使って同じ4つの手順を流す

```bash
node scripts/prepare-npm-demo.mjs /tmp/proofgate-npm-demo 1.3.2
cd /tmp/proofgate-npm-demo && npm install && npx tsc -p tsconfig.json && cd -
node scripts/demo-fix.mjs --app-dir /tmp/proofgate-npm-demo
```

## 5. 例外は修正ではない

CDK では、作者が指摘を承認（acknowledge）できます。

```ts
Validations.of(app).acknowledge({ id: "ProofGate::PG-IAM-004", reason: "..." });
```
すると、合成は**何も出力せずに**成功します。経路は残ったままです。試用アプリで試してください。

```bash
cd examples/trial-app
PROOFGATE=1 pnpm exec cdk synth --quiet -c variant=acknowledged
```
期待する結果: 終了コード 0 で、ProofGate の出力はありません。承認は、チームが受け入れた例外にだけ使い、コードと同じようにレビューしてください。

## 6. ProofGate が検査するもの、しないもの

ProofGate が報告する指摘は3種類です。

- `PG-IAM-004`: 保護対象のバケットへの経路です。`iam:PassRole` と、渡されたロールを動かすサービスを通る経路（AWS Service Reference から作った879の起動アクション。Lambda、ECS、EC2、CodeBuild、Step Functions などです）か、すでにそのようなロールで動いている Lambda 関数、CodeBuild プロジェクト、ステートマシンの変更を通る経路です。
- `PG-IAM-005`: 自分で IAM を書き換えられるロールです（自分のロールにポリシーを付ける、別のロールの信頼ポリシーを書き換える、ロールを作ってポリシーを付ける）。
- `PG-IAM-003`: ProofGate が読めないものです（未対応の構文、不明な管理ポリシー、`Resource` の中のパラメータ）。安全とは見なさず、拒否します。

ProofGate は、アプリのテンプレートを1つずつ検査します。別のスタックにあるロールを渡したり変更したりできるロールは、そのロールと結びつけません。デプロイ用のロールが1つのスタックに、渡せるロールが別のスタックにあると、ProofGate は経路を見ません（リテラルの ARN は黙って受理し、別のスタックから import した値は `PG-IAM-003` で拒否します）。デプロイ用のロールは、渡せるロールと同じスタックに置くか、その経路を手でレビューしてください。
モデル化していないもの: サービスコントロールポリシー、Permissions Boundary、セッションポリシー、リソースポリシー、明示的な Deny、`iam:PassedToService` のような Condition、`sts:AssumeRole` によるロールの連鎖、IAM ユーザーとグループ、スタックをまたぐ参照とアカウントをまたぐ参照、デプロイ後の変更です。詳細は（日本語で、英語の段落付きで）[docs/ASSUMPTIONS.md](ASSUMPTIONS.md) と [docs/SUPPORTED_IAM.md](SUPPORTED_IAM.md) にあります。

## 7. Lean は何を検査するか

1.3.0 からは、TypeScript がテンプレートを読み、モデル（ロール、Statement、信頼するサービス、保護対象のバケット）を Lean のモジュールとして書き、`PG-IAM-004` の指摘の一覧も一緒に書きます。Lean は、モデルから指摘を自分で計算します。その関数の正しさは、すべてのモデルについて証明してあります。関数は、AWS へのリクエストの文字列で書いた規則（「ロールの ARN が存在して、それに対して `iam:PassRole` が許可される、...」）と等しいです。生成したモジュールは、Lean の一覧が TypeScript の一覧と等しいことを、定理として Lean のカーネルに検査させます。上のスタックでは、この一覧は、修正の前は1件の経路、修正の後は0件です。一覧が違うとき、または Lean が動かないときは、スタックを `PG-IAM-003` で拒否し、メッセージに両方の一覧を出します。プラグインは、証明書をどの方法で検査したかを出力します。Lean のカーネル（`decide +kernel`）で検査したか、サービス名の部分にワイルドカードのあるアクションのパターン（たとえば `lambda*:create*`）などでは `native_decide` で検査したかです。`native_decide` は Lean のコンパイラも信頼します。

つまり、Lean が証明するのは、渡されたモデルの性質です。CloudFormation や IAM そのものについては、何も証明しません。Extractor、TypeScript の中での小文字化などの正規化、生成した AWS の表、合成したテンプレートがデプロイされるものだという仮定は、信頼しています。規則は、私たちの IAM のモデルで、本物の IAM エンジンの判定58件と比べてあります。2つの小さい形（既存の関数の変更と、自分で IAM を書き換えるロール）は、TypeScript が計算した真偽値を、今も使います。3つとも、独立したオラクル（`tests/pbt/`）で検査します。[docs/PROOFS.md](PROOFS.md) を参照してください。

## 8. 時間

2026-11-23 に、作者の macOS マシン（Apple シリコン）で、新しくクローンして、pnpm のストアと Lean のツールチェーンはダウンロード済みの状態で計測しました。`pnpm install` 2秒、`pnpm build` 4秒、`pnpm lean:build` 2秒、各 synth は約2秒、`pnpm demo:fix` 7秒です。キャッシュが何もない最初の実行は、新しい GitHub Actions のランナー（`ubuntu-latest`、ジョブ「Demo with the published npm version」、2026-11-23）で、Node.js と pnpm の準備 15秒、elan 1秒未満、1.2.0 の `npm install` とコピーのビルド 9秒、4つの手順 20秒（Lean のツールチェーンのダウンロードと、同梱の Lean プロジェクトの初回ビルドを含む）で、合計 46秒でした。新しい GitHub Codespace（2コアのマシン、2026-11-23）では、開発コンテナのセットアップのスクリプトに 3分21秒かかりました。内訳は、elan 1秒、`pnpm install` 19秒、`pnpm build` 39秒、`pnpm lean:build` 123秒（大半は Lean のツールチェーンのダウンロード）、デモの npm コピー 18秒です。このスクリプトが始まる前に、GitHub がコンテナを作る時間がかかります。これは計測していません。その後、`node scripts/demo-fix.mjs --app-dir ~/proofgate-npm-demo` が、4つの手順を期待どおりの結果で流しました。

（1.3.0 以降の Lean のビルドは、初回に約10秒かかります。デモの `vulnerable-app` の gated synth は、約5秒です。）

## 9. 自分で書いたスタックで試す

`examples/trial-app/src/part2.ts` は、出発点のスタックです。保護対象のバケット `CustomerData`（`arn:aws:s3:::proofgate-trial-customer-data`）が1つあり、ProofGate はすでに登録してあります。ここに自分の Construct を書き足し、ビルドして、合成します。

```bash
pnpm --filter @proofgate-cdk/trial-app build
pnpm --filter @proofgate-cdk/trial-app part2:synth             # 通常の合成: CDK は何も問題を見つけません
pnpm --filter @proofgate-cdk/trial-app part2:synth:proofgate   # ProofGate あり
```
出発点には、まだ IAM ロールがないので、ProofGate が検査するものがありません。ProofGate ありの合成は、終了コード 0 で、`ProofGate is on: protected bucket arn:aws:s3:::proofgate-trial-customer-data` の行だけを出力します。IAM のリソースがないテンプレートは、検査するものがないので受け入れられます。安全だと証明されたからではありません。スタックに Lambda 関数（つまりロール）が入ると、通った合成でも `ProofGate: Lean certificate for Part2Stack.template.json checked by the Lean kernel (decide +kernel)` の行が出ます。この行は、検査が動いたことを示します。CDK は `85 feature flags are not configured` も出しますが、これは CDK 自身の通知です。
拒否の読み方は、第4節の手順2と同じです。誰が（主体）、どのデータに、どうやって（ロール、サービス、変更した関数）、何を変えるか（「Suggested fix」）です。指摘への答え方も同じです。コードを直すか、例外を記録するかです。第5節で、承認（acknowledge）を示しました。承認は、指摘を黙らせるだけで、何も直しません。プラグインの設定には、もう1種類の例外があります。コードの中に残り、レビューで見えます。`new ProofGateValidator({ protectedBucketArns: [...], allowedPassRoleTargets: ["<ロールの Logical ID>"] })` は、そのリストにあるロールを、主体が渡したり、そのロールで動く関数を変更したりすることを許します。チームが許すと決めたロールにだけ使ってください。

ProofGate が答えるのは、1つの問いです。スタックの主体が、別のロールを通って、保護対象のバケットに届けるか（第6節）。バケットの読み取りを与えた関数が、それを持つべきかどうかは、ProofGate は言いません。
