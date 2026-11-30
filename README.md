# ProofGate

**AWS CDKの`cdk synth`の中で動き、保護対象のS3バケットへ届くIAM権限昇格の経路を、デプロイの前に止めるプラグインです。** 最新版は1.3.2（npm）です。

- **試す:** [ProofGateをはじめる](docs/GETTING_STARTED.md)（1つのCDKスタックで、合成、拒否、修正、通過を、AWSアカウントなしで約10分）。ブラウザだけで試すなら、リポジトリの **Code → Codespaces → Create codespace on main**。
- **サイト（英語）:** https://mashharuki.github.io/proofgate/ （概要とクイックスタート）
- **動画（2分33秒）:** https://youtu.be/4JCRq6Zv5I0
- **npm:** [`@proofgate-cdk/cdk-plugin`](https://www.npmjs.com/package/@proofgate-cdk/cdk-plugin)
- **スライド:** [日本語](slides/out/deck.pdf)、[English](slides/out/deck.en.pdf)

**English summary.** ProofGate is a validation plugin for AWS CDK. During `cdk synth` it reads the CloudFormation, builds a small model of roles, policies, trust, and the protected S3 buckets, and stops the synthesis when a principal can reach a protected bucket through another role (for example by passing a role to a new Lambda function). For the `iam:PassRole` path, Lean 4 computes the findings from the model, proves the computation equal to a rule written over AWS request strings, and its kernel checks that its list equals the TypeScript list for each stack. Anything it cannot read is rejected (`PG-IAM-003`), never assumed safe. Start with [Getting started](docs/GETTING_STARTED.en.md) (one stack, four steps, no AWS account, about 10 minutes) or the [site](https://mashharuki.github.io/proofgate/). Lean checks a model that TypeScript builds; it does not prove IAM or CloudFormation semantics. Limits: [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md).

## 概要

ProofGateは、AWS CDKが生成したCloudFormationを解析し、危険なIAM権限昇格経路をデプロイ前に見つけて、合成を止めるCDK Validation Pluginです。`iam:PassRole`の経路では、Leanが指摘を計算し、Leanのカーネルが、TypeScriptの計算結果と一致することを検査します。

現在の実装では、対応範囲内のIAM構成において、`iam:PassRole`と起動サービス（Lambda、ECS、EC2、CodeBuild、Step Functionsなど、ロールを渡して動かせるサービス）の操作権限を組み合わせ、渡したロールを経由して保護対象S3バケットへ到達する経路を検査します。さらに、`iam:PassRole`がなくても、すでにそのロールで動いているLambda関数、CodeBuildプロジェクト、Step Functionsのステートマシンを変更できる経路も検査します。ロールが自分でIAMを書き換えられる構成（自分のロールへのポリシーの付与など）は、別のルール`PG-IAM-005`で検査します。安全条件を満たさないスタックは、通常のCDKワークフロー内でデプロイ前に拒否されます。

![ProofGateのアーキテクチャ概念図](docs/images/proofgate-architecture-ja.png)

> [!IMPORTANT]
> ProofGateが現在検証するのは、すべてのIAMロールが一般的な意味で最小権限であることではありません。対応するCloudFormation・IAM構文と設定された保護対象バケットを前提として、下に書く特定の権限昇格経路を検査し、見つけたら合成を止めます。Leanが検査するのは、TypeScriptが作ったモデルです。IAMやCloudFormationそのものの正しさを証明するものではありません。

## 解決しようとしている課題

IAMの危険性は、単一のポリシーや単一のロールだけを見ても分からない場合があります。個別には正当そうに見える権限でも、次の権限が異なるロールをまたいで組み合わさると、保護データへ到達する権限昇格経路になります。

1. IAMプリンシパルが対象ロールに対する`iam:PassRole`権限を持っている
2. 同じプリンシパルが、ロールを渡してサービスを動かす操作（起動アクション）を持っている。たとえば、Lambda関数の作成や設定の更新、ECSのタスクの実行、EC2のインスタンスの起動、CodeBuildのプロジェクトの作成です（Lambdaの設定の更新では実行ロールとレイヤーを変えられるため、コードの更新権限は要りません。1.1.1までは、ロール設定とコードの両方の更新を要求していました。1.1.2まではLambdaだけを検査していました）
3. 対象ロールが、そのサービスを信頼している
4. 対象ロールが設定で指定された保護対象S3バケットへアクセスできる

`iam:PassRole`が要らない形もあります。主体が、保護対象バケットを読めるロールで動いている既存のLambda関数のコードを書き換えられる（`lambda:UpdateFunctionCode`）、既存のCodeBuildプロジェクトのビルドを`buildspecOverride`付きで始められる（`codebuild:StartBuild`）、既存のステートマシンの定義を更新できる（`states:UpdateStateMachine`）場合です。新しいコードや定義は、そのロールの権限で動きます。
ロールが自分でIAMを書き換えられる場合も、同じ結果になります。自分のロールにポリシーを付けられる（`iam:PutRolePolicy`、`iam:AttachRolePolicy`）、バケットに届く別のロールの信頼ポリシーを書き換えられる（`iam:UpdateAssumeRolePolicy`）、ロールを作ってポリシーを付けられる（`iam:CreateRole`と付与）場合です。ProofGateは、これを`PG-IAM-005`として報告します。

通常の`cdk synth`は有効なCloudFormationを生成できますが、その構成がアプリケーション固有の安全条件を満たしているかまでは判断しません。人手によるレビューだけで、複数のIAM Statement、信頼ポリシー、Lambda操作権限、S3アクセスの関係を継続的に追跡することも困難です。

ProofGateは、このような「権限の組み合わせによって初めて成立する攻撃経路」を、デプロイ前の再現可能な検証対象にします。

## アプローチ方法

ProofGateは、CDKの合成処理に次の検証パイプラインを追加します。

1. **CloudFormationを取得する**: CDK Validation Pluginとして、`cdk synth`が生成したテンプレートを受け取ります。
2. **IAM情報を抽出する**: ロール、インラインポリシー、信頼関係、`Action`、`Resource`を、CDKに依存しない中間モデルへ変換します。
3. **候補経路を評価する**: TypeScript評価器が、PassRole、起動アクション、そのサービスへの信頼、保護対象S3アクセスの組み合わせを、サービスごとに列挙します。起動アクションは、AWS Service Referenceから生成した表（879件）です。あわせて、ロールで動く既存のリソースを変更できる経路（PassRoleなし）と、ロールがIAMを書き換えられる経路も列挙します。
4. **Leanで安全条件を検査する**: モデル（ロール、Statement、信頼するサービス、保護バケット）をLeanモジュールとして書き、`iam:PassRole`の経路の指摘をLeanが自分で計算します。その計算が、文字列で書いた規則と一致することは、すべてのモデルについて証明してあります。生成したモジュールは、Leanの一覧がTypeScriptの一覧と等しいことを、Leanのカーネルに検査させます。他の2つの形（`ImplicitPath`、`PolicyWritePath`）は、真偽値の論理積をLeanが検査します（[証明](docs/PROOFS.md)）。
5. **CDKへ結果を返す**: 危険な経路は`PG-IAM-004`（ロールがIAMを書き換える経路は`PG-IAM-005`）として拒否し、未対応構文やTypeScriptとLeanの判定不一致は`PG-IAM-003`としてFail Closedで拒否します。

LeanがIAMやCloudFormationの意味論全体を証明するとは主張しません。Leanが扱うのは、CloudFormationからTypeScriptで抽出・正規化して書いたモデルです。抽出器、入力の正規化、AWSの表は信頼する部分で、テストと独立Oracleで検証します。規則は、私たちのIAMのモデルで、IAMポリシーエンジンの観測58件と比べてあります。TypeScript評価器は、Leanとは独立した第二の実装として残し、両者が食い違えばデプロイ前に拒否します。

このリポジトリはKiroに依存しません。TypeScript、Lean 4、pnpm、およびAWS CDKの安定版`IPolicyValidationPlugin` APIを使用します。

## 検証の結果

数字はすべて、このリポジトリの文書か測定から取っています。

| 何を確かめたか                                                                        | 結果                                                                                                                                                  |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 本物のIAMエンジンの判定（`iam:SimulateCustomPolicy`）をLeanの定理にして、規則と比べる | 58件（[証明](docs/PROOFS.md)）                                                                                                                        |
| 生成テスト: 独立に書いたオラクル、TypeScript評価器、Leanの照合                        | 1回の実行で2,000件。初期版では532件の見逃しを見つけ、原因の2つの不具合を直して0件                                                                     |
| 実際のCDKコードに近い構成。期待する結果を、実行の前にコミットした                     | 84構成（[結果](docs/REAL_STACKS.md)）。外れた予想は1件（RS-70）で、記録を訂正した                                                                     |
| pathfinding.cloudの公開された昇格経路                                                 | 91経路中60件を指摘（ロールを渡す形は47件中46件）。攻撃の前提を2つのロールのモデルで再現しただけで、実際に攻撃が成立するかは見ていない                 |
| 架空のショップアプリの27変種（`examples/scale-stacks`）                               | 1.3.2で、危険な15変種のうち14件を指摘し、安全な変種を拒否した件数は0。見逃した1件は、スタックをまたぐ経路                                             |
| 自分たちの公開版の不具合                                                              | 3件を見つけて直した: `iam:PassRole`の見逃し（1.2.1）、ロールが多いと`cdk synth`が終わらない（1.3.1）、`EcsRunTask`を含むスタックの全体拒否（1.3.2）   |
| 時間                                                                                  | デモのスタックで、拒否される合成が約5秒（ProofGateなしで約1.5秒）、直した後は約2秒。121ロール、約600KBのテンプレートで、29〜42秒（1.3.2より前の測定） |

利用者による試用は、手順書（[`docs/submission/trial-protocol.ja.md`](docs/submission/trial-protocol.ja.md)）を用意しましたが、結果はまだありません。

## 必要な環境

- Node.js 26以降（`.nvmrc`では26.13.1に固定）
- pnpm 11
- `elan`で導入したLean 4 / Lake（正確なバージョンは`packages/cdk-plugin/lean/lean-toolchain`で固定）

## デモの実行

```bash
pnpm install
pnpm build
pnpm lean:build

# 通常のsynthは両方とも成功する
pnpm --filter @proofgate-cdk/safe-app synth
pnpm --filter @proofgate-cdk/vulnerable-app synth

# ProofGateはsafe-appを許可する
pnpm --filter @proofgate-cdk/safe-app synth:proofgate

# ProofGateはvulnerable-appをPG-IAM-004、終了コード1で拒否する
pnpm --filter @proofgate-cdk/vulnerable-app synth:proofgate
```

4つの手順（通常の合成、ProofGate付きで拒否、1つの文を削除、もう一度ProofGate付きで通過）を、まとめて実行して確かめるには、`pnpm demo:fix`です。このリポジトリのCIは、公開したnpmの版で、同じ4つの手順を毎回実行します（Actionsの「CI」、ジョブ「Demo with the published npm version」）。

自動テスト一式は`pnpm test`で実行できます。生成テスト（独立したオラクルとLeanによる照合、CloudFormation断片の読み戻し）の実行方法と環境変数は、[`tests/pbt/README.md`](tests/pbt/README.md)（英語）を参照してください。

コード品質チェックは次のコマンドで実行できます。

```bash
pnpm quality
```

このコマンドはBiomeによるフォーマット・Lint・Assist検査、Knipによる未使用ファイル・依存関係・export検査、jscpdによる重複コード検査を順番に実行します。自動修正可能なBiomeの指摘は`pnpm biome:fix`で修正できます。

## 検証に使う例とデータ

- `examples/safe-app`、`examples/vulnerable-app`: デモの2つのアプリ（上記）。
- `examples/real-stacks`: 実際のCDKコードに近い84の構成（RS-01〜RS-84）。`pnpm real-stacks`で評価用の14構成を期待表と比べます。ほかの構成の組は`--holdout`、`--probe`、`--launch`、`--incident`、`--implicit`、`--policy-write`、`--trial2`で選びます。結果は[実スタックでの試験結果](docs/REAL_STACKS.md)にあります。
- `examples/trial-app`: 利用者と同じ形で試す24の変種のアプリ。`pnpm --filter @proofgate-cdk/trial-app variants`で、すべての変種を期待表と比べます。npmの公開版との比較の手順は[`examples/trial-app/README.md`](examples/trial-app/README.md)にあります。
- `tests/pathfinding-benchmark.test.ts`: Datadogの[pathfinding.cloud](https://pathfinding.cloud/)（Apache-2.0）のAWSの91経路を、2つのロールのモデルにして測ります。今の`main`は91経路中60件を指摘します（`PG-IAM-004`が52件、`PG-IAM-005`が8件）。攻撃の前提だけを再現したもので、実際に攻撃が成立するかは見ていません。
- `tests/pbt/`: 独立したオラクル、TypeScript評価器、Leanの3者を照合する生成テスト（`pnpm test`に含まれます）。

いずれもAWSの認証情報とデプロイを使いません（合成だけです）。

English: examples and data used for verification. `examples/real-stacks` has 84 realistic CDK Patterns (`pnpm real-stacks`, other sets by flag; results in `docs/REAL_STACKS.md`). `examples/trial-app` has 24 variants that try ProofGate the way a user does (`pnpm --filter @proofgate-cdk/trial-app variants`). The pathfinding.cloud benchmark (91 AWS paths as two-role models) reports 60 paths on `main` (52 `PG-IAM-004`, 8 `PG-IAM-005`); it reproduces only the preconditions of each attack. `tests/pbt/` compares an independent oracle, the evaluator, and Lean. No AWS credentials or deployment are used.

## 公開版と開発版

npmの最新版は1.3.2（2026-11-29公開、4パッケージとも同じ版）で、このREADMEが説明する`main`の内容と同じです。版ごとの変更は[CHANGELOG](CHANGELOG.md)にあります。要点は次のとおりです。

- 1.3.2: CDKがStep Functionsの`EcsRunTask`で書く`Fn::Select`（`Fn::Split`を含む）を読めるようにしました。それまでは、そのスタック全体が`PG-IAM-003`でした。
- 1.3.1: ロールが多いスタックで`cdk synth`が終わらない問題の修正です。Leanの実行に時間制限（カーネル60秒、`native_decide`は300秒）を付け、超えたら`PG-IAM-003`で拒否します。渡せるロールの組が24を超えるスタックは、最初から`native_decide`で検査し、方法を出力に表示します。
- 1.3.0: `iam:PassRole`の経路の指摘を、Leanが自分で計算します。その計算が、文字列で書いた規則と一致することを、すべてのモデルについて証明してあります（[証明](docs/PROOFS.md)）。判定は1.2.1と変わりません。
- 1.2.1: `:role/`という文字列を含まない`iam:PassRole`のResource（`arn:aws:iam::123456789012:*`など）を数えていなかった、1.2.0の見逃しの修正です。
- 1.2.0まで: Lambda以外の起動サービス（879の起動アクション）、`iam:PassRole`の要らない経路、ロール自身がIAMを書き換える経路（`PG-IAM-005`）、設定項目`allowedPolicyWriters`。

English: npm has 1.3.2 (published 2026-11-29, the same version for all four packages), which is what this README describes; see the [CHANGELOG](CHANGELOG.md). 1.3.2 reads the `Fn::Select` that CDK writes for a Step Functions `EcsRunTask` (before, the whole stack was `PG-IAM-003`). 1.3.1 adds time limits to Lean (60 s for the kernel check, 300 s for `native_decide`; a run that exceeds them is `PG-IAM-003`) and uses `native_decide` from the start above 24 passable pairs of roles, with the method shown. 1.3.0 lets Lean compute the findings of the `iam:PassRole` shape itself, proved equal to a rule written over strings. 1.2.1 fixes a missed path of 1.2.0: an `iam:PassRole` Resource without the literal `:role/` was never counted.

## 公開パッケージ

次の4パッケージをnpmで公開しています。

- `@proofgate-cdk/cdk-plugin`: CDK利用者向けのValidation Plugin。固定済みLeanプロジェクトを同梱
- `@proofgate-cdk/core`: TypeScript参照評価器とLeanモジュール生成器
- `@proofgate-cdk/extractor`: CloudFormation IAM Extractor
- `@proofgate-cdk/model`: CDK非依存の中間モデル

公開前に、各tarballのエントリーポイント、型定義、README、ライセンス、Leanソース、workspace依存のsemver変換を検査できます。

```bash
pnpm pack:check
```

公開は、`pnpm publish -r --access public`で4パッケージを同じ版で出します（`workspace:`の依存をsemverへ変換するため、`npm publish`は使いません）。

## CDKへの導入

```bash
pnpm add @proofgate-cdk/cdk-plugin
```

Node.js 26以降と、`elan`で導入したLean 4 / Lakeが必要です。

```ts
import { App, Validations } from "aws-cdk-lib";
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";

const app = new App();
Validations.of(app).addPlugins(
  new ProofGateValidator({
    protectedBucketArns: ["arn:aws:s3:::production-data"],
  }),
);
```

プラグインは`IPolicyValidationContext.templatePaths`を読み取り、意図的に範囲を限定したIAMモデルを抽出します。次に、モデルをLeanモジュールとして書き、Leanが計算した指摘の一覧がTypeScriptの一覧と等しいことを、Leanカーネルに検査させます。未対応のポリシー構文は`PG-IAM-003`として報告し、Fail Closedで拒否します。

## 導入ガイド

試用アプリ（[`examples/trial-app`](examples/trial-app/README.md)）と、1.3.2で確かめた手順と注意点です。くわしい手順は[ProofGateをはじめる](docs/GETTING_STARTED.md)にあります。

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
7. **モデルの外にあるもの**: SCP、Permissions Boundary、リソースポリシー、Explicit Deny、条件（`iam:PassedToService`など）、スタックやアカウントをまたぐ参照（デプロイ用のロールと、渡せるロールが別のスタックにあると、ProofGateは経路を見ません。同じスタックに置いてください）、Lambda、CodeBuild、Step Functions以外のサービスでの`iam:PassRole`の要らない経路、IAMユーザーとグループ、ロールの連鎖、デプロイ後のドリフトです。詳しくは[前提・信頼境界](docs/ASSUMPTIONS.md)を見てください。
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

ProofGateは完全なIAM評価器ではありません。テンプレート内の`AWS::IAM::Role`、インラインポリシー、ロールに付けた`AWS::IAM::Policy`、表にある7件の管理ポリシー、`AWS::IAM::InstanceProfile`を読みます。`Resource`は、リテラル、`Fn::Join`、`Fn::Sub`、`Fn::Select`（リテラルの配列と`Fn::Split`）、疑似パラメータ、同じテンプレートのバケット、ロール、Lambda関数、CodeBuildプロジェクト、ステートマシンへの`Ref`と`Fn::GetAtt`を読みます。それ以外は`PG-IAM-003`で拒否します。デプロイ制御として使用する前に、[対応するIAM構文](docs/SUPPORTED_IAM.md)と[前提・信頼境界](docs/ASSUMPTIONS.md)を確認してください。

実際のCDKコードに近い構成での結果は、標本です。ほかのプロジェクトで同じ結果になるとは限りません。結果の表は[実スタックでの試験結果](docs/REAL_STACKS.md)にあります。
ロールで動くリソース（Lambda関数、CodeBuildプロジェクト、ステートマシン）を主体が変更できる経路は、`iam:PassRole`がなくても検査します。ロールが自分でIAMを書き換えられる構成は`PG-IAM-005`です（`docs/SUPPORTED_IAM.md`）。IAMリソースを含まないテンプレート（ロールのないスタック）は、検査するプリンシパルがないため受理します。「証明済み」という意味ではありません（`docs/SUPPORTED_IAM.md`）。S3アクセスは、保護対象バケット内の一部（プレフィックスや単一オブジェクト）へのアクセスも検出します。オブジェクトの過去の版の読み取りと削除、ACLの変更、複製といったAction（44個）に加えて、バケットポリシーやACLを変えられるAction、複製とライフサイクルの設定も数えます（`docs/SUPPORTED_IAM.md`）。`Resource`にIAMポリシー変数（`${aws:username}`など）を含むStatementは評価せず、`PG-IAM-003`で拒否します。
