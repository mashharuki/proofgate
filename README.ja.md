# ProofGate

[English](README.md) | 日本語

## LPサイトとデモビデオへのリンク

- サイト（クイックスタート付き、英語）: https://mashharuki.github.io/proofgate/
- デモ動画（2分33秒）: https://youtu.be/4JCRq6Zv5I0
- npm: [`@proofgate-cdk/cdk-plugin`](https://www.npmjs.com/package/@proofgate-cdk/cdk-plugin) 1.3.2
- 何も入れずに試す: [ProofGateをはじめる](docs/GETTING_STARTED.md)（GitHub Codespaces、AWSアカウント不要、約10分）
- スライド: [日本語](slides/out/deck.pdf)、[English](slides/out/deck.en.pdf)

## ショートディスクリプション

ProofGateは、AWS CDK向けの形式検証ベースのセキュリティツールです。保護対象のS3バケットへの意図しないIAMアクセス経路を検出し、デプロイを未然に阻止します。`iam:PassRole`の経路では、Lean 4が指摘を計算し、その計算が規則と等しいことを定理で示しています。ほかの経路では、TypeScriptが計算した結果をLean 4が検査します。

![ProofGateの全体像: CDKアプリからCloudFormationテンプレートを作り、IAM情報の抽出結果をTypeScriptの判定とLean 4の検査へ渡し、2つの判定の一致を確かめて、デプロイするかブロックするかを決めます。下段の経路は、iam:PassRole、Lambdaの権限、保護対象のS3バケットです。](docs/images/proofgate-architecture-ja.png)

_`iam:PassRole`の経路という1つの形を描いた図です。2つの実装の判定が一致しなければ、スタックはブロックされます。ほかの形と、それぞれでLean 4が示すことと示さないことは、[docs/PROOFS.md](docs/PROOFS.md)にあります。_

## ディスクリプション

ProofGateは、CDKのValidation Pluginです。`cdk synth`が生成したCloudFormationを読み、ロール、ポリシー、信頼関係、保護対象バケットの小さなモデルを作り、あるプリンシパルが別のロールを経由して保護対象バケットへ届くときに、合成を止めます。メッセージには、プリンシパル、ロール、サービス、バケット、修正の案が出ます。

指摘は4種類です（`PG-IAM-006`と、広がった`PG-IAM-004`、`PG-IAM-005`は、1.3.2より後の`main`にあり、まだnpmにはありません。[CHANGELOG](CHANGELOG.md)を参照）。

- `PG-IAM-004`: 保護対象バケットへ届く経路。`iam:PassRole`と起動アクション（AWS Service Referenceから生成した879件）の組み合わせか、すでにそのロールで動いているリソース（Lambda関数、CodeBuildプロジェクト、ステートマシン。`main`ではEC2インスタンス、起動テンプレート、ECSのタスク定義、SageMakerのノートブック、App Runner、Batchのジョブ定義、Bedrock AgentCoreのランタイムとコードインタープリターも）の変更です。
- `PG-IAM-005`: ロールが自分でIAMを書き換えられる構成（`main`では、IAMユーザーの資格情報を作れる構成も）。
- `PG-IAM-006`: インターネット上の誰でも保護対象バケットへ届く構成。CognitoのIDプールのゲストロール、または`Principal: "*"`のバケットポリシーです（`main`のみ）。
- `PG-IAM-003`: 読めないもの、または2つの実装の判定の食い違い。拒否し、安全とは見なしません。

デモにAWSアカウントは要りません。通常の`cdk synth`は終了コード0、ProofGate付きは`PG-IAM-004`で終了コード1、1つの文を削除すると、ProofGate付きで終了コード0です。CIは毎回、この4手順を実行します。

どう確かめたか（くわしくは[docs/PROOFS.md](docs/PROOFS.md)と[docs/REAL_STACKS.md](docs/REAL_STACKS.md)）:

- 本物のIAMエンジンの判定58件を、規則と比べた。
- 生成テスト: 1回の実行で2,000件（独立したオラクル、TypeScript、Lean）。初期版で532件の見逃しを見つけ、2つの原因を直した。
- 実際のCDKコードに近い113構成（1.3.2までは84構成）。期待する結果は、実行の前にコミットした。
- pathfinding.cloudの91経路中78件（1.3.2では60件）。各経路の前提を再現したもので、実際の攻撃が成立するかは見ていない。
- 自分たちの公開版の不具合3件（1.2.1、1.3.1、1.3.2）を、これらの検証で見つけて直した。

モデルの外にあるもの: S3バケット以外の保護対象（保護できる対象はS3だけです）、SCP、Permissions Boundary、上記の公開バケットポリシー以外のリソースポリシー、Explicit Deny、条件（条件のある公開バケットポリシーのStatementは、評価せず拒否します）、ロールの連鎖、IAMユーザーとグループ、スタックをまたぐ経路（[docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md)）。既知の穴は、1行ずつ[docs/COVERAGE.md](docs/COVERAGE.md)にあります。Leanが検査するのは、TypeScriptが作ったモデルです。IAMやCloudFormationの意味論を証明するものではありません。

Kiro IDEで開発しました（spec、steering、フック、MCP）: [docs/submission/kiro-usage.md](docs/submission/kiro-usage.md)。ProofGate自体は、実行時にKiroに依存しません。

## 解決しようとしている課題

IAMのStatementは、1つずつ見ればもっともらしくても、組み合わさるとデータへの経路になります。`iam:PassRole`の経路は、次の4つがそろうと成立します。

1. プリンシパルが、対象ロールへの`iam:PassRole`を持っている。
2. 同じプリンシパルが、ロールをサービスへ渡す起動アクション（Lambda、ECS、EC2、CodeBuild、Step Functionsなど）を持っている。
3. 対象ロールが、そのサービスを信頼している。
4. 対象ロールが、保護対象のS3バケットへ届く。

リンターはStatementを1つずつ見るので、「このプリンシパルは、あのロールを経由して、このバケットへ届く」とは言いません。`iam:PassRole`が要らない形も2つあります。バケットに届くロールで動いている既存のLambda関数、CodeBuildプロジェクト、ステートマシンを変更できる場合と、ロールが自分でIAMを書き換えられる場合です。

## アプローチ方法

1. **抽出:** プラグインが`cdk synth`のテンプレートを読み、CDKに依存しないモデルを作ります。未対応の構文は、JSONのパス付きで拒否します。
2. **評価:** TypeScriptの評価器が、指摘の一覧を作ります。
3. **Leanで検査:** モデルをLean 4のモジュールとして書きます。`iam:PassRole`の経路では、Leanが指摘を自分で計算し、その計算が、文字列で書いた規則と一致することを証明してあります（[docs/PROOFS.md](docs/PROOFS.md)）。Leanのカーネルが、Leanの一覧とTypeScriptの一覧が等しいことを検査します。食い違うか、Leanが動かなければ、拒否します。Leanの実行には時間制限があります。
4. **報告:** 指摘をCDKの違反として返し、終了コード1にします。

抽出器、入力の正規化、AWSの表、「テンプレートがデプロイされるものと同じ」という前提は、信頼する部分で、独立したオラクルでテストしています。

## 導入方法

必要なもの: Node.js 26以降と、[elan](https://github.com/leanprover/elan)で導入したLean 4 / Lake。

```bash
npm install @proofgate-cdk/cdk-plugin
```

```ts
import { App, Validations } from "aws-cdk-lib";
import { ProofGateValidator } from "@proofgate-cdk/cdk-plugin";

const app = new App();

// 普段のsynthとdeployに影響させないため、PROOFGATE=1のときだけ登録します。
if (process.env.PROOFGATE === "1") {
  Validations.of(app).addPlugins(
    new ProofGateValidator({ protectedBucketArns: ["arn:aws:s3:::production-data"] }),
  );
}
```

```bash
PROOFGATE=1 npx cdk synth
```

保護対象バケットには、固定の名前とリテラルのARNを使います。違反があると、終了コード1です。

もっと知りたいとき:

- [ProofGateをはじめる](docs/GETTING_STARTED.md): デモの4手順と、自分で書くスタックでの試し方。
- [導入ガイドと対応範囲](docs/ADOPTION.md): よくある`PG-IAM-003`と直し方、各指摘への答え方、対応する構文。
- [開発とリリースの手引き](docs/DEVELOPMENT.md)、[CHANGELOG](CHANGELOG.md)。

ライセンス: Apache-2.0。
