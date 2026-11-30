# 開発とリリースの手引き

README から移した、このリポジトリを開発する人向けの内容です（デモの実行、検証に使う例とデータ、公開パッケージ、版ごとの変更の要点）。内容は移しただけで、変えていません。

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

自動テスト一式は`pnpm test`で実行できます。生成テスト（独立したオラクルとLeanによる照合、CloudFormation断片の読み戻し）の実行方法と環境変数は、[`tests/pbt/README.md`](../tests/pbt/README.md)（英語）を参照してください。

コード品質チェックは次のコマンドで実行できます。

```bash
pnpm quality
```

このコマンドはBiomeによるフォーマット・Lint・Assist検査、Knipによる未使用ファイル・依存関係・export検査、jscpdによる重複コード検査を順番に実行します。自動修正可能なBiomeの指摘は`pnpm biome:fix`で修正できます。

## 検証に使う例とデータ

- `examples/safe-app`、`examples/vulnerable-app`: デモの2つのアプリ（上記）。
- `examples/real-stacks`: 実際のCDKコードに近い84の構成（RS-01〜RS-84）。`pnpm real-stacks`で評価用の14構成を期待表と比べます。ほかの構成の組は`--holdout`、`--probe`、`--launch`、`--incident`、`--implicit`、`--policy-write`、`--trial2`で選びます。結果は[実スタックでの試験結果](REAL_STACKS.md)にあります。
- `examples/trial-app`: 利用者と同じ形で試す24の変種のアプリ。`pnpm --filter @proofgate-cdk/trial-app variants`で、すべての変種を期待表と比べます。npmの公開版との比較の手順は[`examples/trial-app/README.md`](../examples/trial-app/README.md)にあります。
- `tests/pathfinding-benchmark.test.ts`: Datadogの[pathfinding.cloud](https://pathfinding.cloud/)（Apache-2.0）のAWSの91経路を、2つのロールのモデルにして測ります。今の`main`は91経路中60件を指摘します（`PG-IAM-004`が52件、`PG-IAM-005`が8件）。攻撃の前提だけを再現したもので、実際に攻撃が成立するかは見ていません。
- `tests/pbt/`: 独立したオラクル、TypeScript評価器、Leanの3者を照合する生成テスト（`pnpm test`に含まれます）。

いずれもAWSの認証情報とデプロイを使いません（合成だけです）。

English: examples and data used for verification. `examples/real-stacks` has 84 realistic CDK Patterns (`pnpm real-stacks`, other sets by flag; results in `docs/REAL_STACKS.md`). `examples/trial-app` has 24 variants that try ProofGate the way a user does (`pnpm --filter @proofgate-cdk/trial-app variants`). The pathfinding.cloud benchmark (91 AWS paths as two-role models) reports 60 paths on `main` (52 `PG-IAM-004`, 8 `PG-IAM-005`); it reproduces only the preconditions of each attack. `tests/pbt/` compares an independent oracle, the evaluator, and Lean. No AWS credentials or deployment are used.

## 公開版と開発版

npmの最新版は1.3.2（2026-11-29公開、4パッケージとも同じ版）で、このREADMEが説明する`main`の内容と同じです。版ごとの変更は[CHANGELOG](../CHANGELOG.md)にあります。要点は次のとおりです。

- 1.3.2: CDKがStep Functionsの`EcsRunTask`で書く`Fn::Select`（`Fn::Split`を含む）を読めるようにしました。それまでは、そのスタック全体が`PG-IAM-003`でした。
- 1.3.1: ロールが多いスタックで`cdk synth`が終わらない問題の修正です。Leanの実行に時間制限（カーネル60秒、`native_decide`は300秒）を付け、超えたら`PG-IAM-003`で拒否します。渡せるロールの組が24を超えるスタックは、最初から`native_decide`で検査し、方法を出力に表示します。
- 1.3.0: `iam:PassRole`の経路の指摘を、Leanが自分で計算します。その計算が、文字列で書いた規則と一致することを、すべてのモデルについて証明してあります（[証明](PROOFS.md)）。判定は1.2.1と変わりません。
- 1.2.1: `:role/`という文字列を含まない`iam:PassRole`のResource（`arn:aws:iam::123456789012:*`など）を数えていなかった、1.2.0の見逃しの修正です。
- 1.2.0まで: Lambda以外の起動サービス（879の起動アクション）、`iam:PassRole`の要らない経路、ロール自身がIAMを書き換える経路（`PG-IAM-005`）、設定項目`allowedPolicyWriters`。

English: npm has 1.3.2 (published 2026-11-29, the same version for all four packages), which is what this README describes; see the [CHANGELOG](../CHANGELOG.md). 1.3.2 reads the `Fn::Select` that CDK writes for a Step Functions `EcsRunTask` (before, the whole stack was `PG-IAM-003`). 1.3.1 adds time limits to Lean (60 s for the kernel check, 300 s for `native_decide`; a run that exceeds them is `PG-IAM-003`) and uses `native_decide` from the start above 24 passable pairs of roles, with the method shown. 1.3.0 lets Lean compute the findings of the `iam:PassRole` shape itself, proved equal to a rule written over strings. 1.2.1 fixes a missed path of 1.2.0: an `iam:PassRole` Resource without the literal `:role/` was never counted.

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

## 必要な環境

- Node.js 26以降（`.nvmrc`では26.13.1に固定）
- pnpm 11
- `elan`で導入したLean 4 / Lake（正確なバージョンは`packages/cdk-plugin/lean/lean-toolchain`で固定）
