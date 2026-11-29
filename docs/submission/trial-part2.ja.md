# 試用 Part 2: スタックを自分で書く（日本語）

英語版: [trial-part2.md](trial-part2.md)。内容は同じです。spec `proofgate-kiroween-submission` の R6、Part 2 です。同じセッションの中で、`trial-protocol.ja.md` の Part 1 の後に行います。Part 1 は、与えられたスタックを直してもらいます。Part 2 は、ProofGate を有効にして、仕事で書くのと同じように、スタックを**書いて**もらいます。CDK の利用者が最初に何を書くか、ProofGate がそれに何と言うか、その後に何をするかが分かります。試用は、ユーザー（ProofGate の作者）が行います。Kiro はこのページを書き、ユーザーが送った結果だけを記録します。

## 参加者に渡すもの

1. 出発点のファイル `examples/trial-app/src/part2.ts` と、`docs/GETTING_STARTED.md` の第9節。
2. 次のタスク。読み上げるか、文字で送ります。一字一句このとおりに。
   > `examples/trial-app/src/part2.ts` は、出発点の CDK スタックです。顧客のデータを入れるバケット `CustomerData` が1つあります。このスタックに、次の3つを足してください。(1) `ReportFunction`: `CustomerData` のオブジェクトを読む Lambda 関数。(2) `PublicApiFunction`: 一般に公開する、API Gateway の REST API の後ろにある Lambda 関数。`CustomerData` を読んではいけません。(3) `Deploy`: この2つの関数をデプロイするために、そのロールを使う CodeBuild プロジェクト。2つの関数を作成・更新できます。ProofGate は、ファイルにすでに登録してあります。`docs/GETTING_STARTED.md` だけを使って、コードを書き、ProofGate を有効にして synth し、ProofGate がスタックを受け入れるようにしてください。チームに例外が必要だと思うなら、例外を使う前に、そう言って、理由を言ってください。作業しながら、考えていることを声に出してください。
3. 観察者用のシート（`trial-sheet.ja.md` の Part 2 の節）。

これ以外は渡しません。参照解も、`iam:PassRole` のヒントも、ProofGate の説明も、なしです。下の参照解は、リポジトリの中（`examples/trial-app/src/part2-solutions.ts`）にあります。Part 1 の `fix.patch` と同じです。参加者には、ガイドと出発点のファイルだけを使うようにお願いします。

## 時間

- タスクの時間: タスクを読み上げたときから、参加者が「終わった」と言うか、やめるまで。観察者は30分でタスクを止め、参加者がどこまで進んでいたかを書きます。
- 観察者が言ってよいことは Part 1 と同じです（`trial-protocol.ja.md`「観察者が言ってよいこと」）。ProofGate、CDK、コードについての質問には、「ガイドを使ってください」と言います。

## 観察者が記録するもの（シートの Part 2）

- 3つの部分（`ReportFunction`、`PublicApiFunction`、`Deploy`）それぞれについて、参加者が最初に書いたもの（貼り付けるか、説明する）。それに ProofGate が言ったこと（終了コードとルール ID）。
- 最初に、デプロイの権限を広く書いたか（`*` への `iam:PassRole`）。その理由。
- 拒否の後: どこを見たか、何を変えたか、次の実行が受け入れられたか。
- 承認（`Validations.of(app).acknowledge`）、`allowedPassRoleTargets`、管理ポリシー `AdministratorAccess` を使ったか。その理由。
- 最終のコード（出発点との差分）。
- 読み違えた文、質問した文、分かりにくいと言った文（引用する）。
- 最後に、Part 1 の3つの質問と、もう1つ。一字一句、書き留めます。**「あなたの最終スタックで、`PublicApiFunction` は `CustomerData` を読む方法を持っていますか」。** 観察者は、答えにコメントしません。

## 参照解（観察者用。参加者には見せない）

観察者は、参加者が書いたものを、これと比べます。どの行も、ProofGate 1.3.1（ワークスペースのパッケージ）で、2026-11-29 に合成した結果です。`pnpm --filter @proofgate-cdk/trial-app part2:solutions` が、すべてを実行して、結果を `examples/trial-app/data/expected-part2.json` と比べます。予想（`data/predictions-part2.txt`）は、最初の実行の前に書きました。8件とも一致しました。

| 参照解              | 内容                                                                                                                                                   | ProofGate                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `natural-wide`      | `Deploy` に、`*` への `iam:PassRole`、`*` への `lambda:CreateFunction`、`*` への `lambda:UpdateFunctionCode`。最初の下書きとして、いちばんありそうな形 | `PG-IAM-004` が2件。`ReportFunction` のロールを渡して関数を作る経路と、`ReportFunction` を変更する経路                      |
| `scoped-to-public`  | `Deploy` は、`PublicApiFunction` のロールだけを渡せ、`PublicApiFunction` だけを変更できる。`ReportFunction` は、通常のスタックのデプロイで配備する     | 通る                                                                                                                        |
| `update-only-wide`  | `iam:PassRole` はなく、`*` への `lambda:UpdateFunctionCode` だけ                                                                                       | `PG-IAM-004`（バケットを読むロールで動く `ReportFunction` の変更）                                                          |
| `grant-pass-helper` | `report.role.grantPassRole(deploy.role)` と、`*` への `lambda:CreateFunction`                                                                          | `PG-IAM-004`                                                                                                                |
| `allowed-target`    | `natural-wide` に、`ReportFunction` のロールを指定した `allowedPassRoleTargets` を足す。コードの中に残る例外で、レビューで見える                       | 通る                                                                                                                        |
| `acknowledged`      | `natural-wide` に、`Validations.of(app).acknowledge` を足す                                                                                            | 通る。**出力は一切ありません。** 経路は残っています                                                                         |
| `shared-role`       | 2つの関数が1つのロールを共有し、そのロールがバケットを読む。`Deploy` は何も渡せない                                                                    | 通る。公開関数が顧客データを直接読むことについての規則が ProofGate にないため。スタックが安全だという意味では**ありません** |
| `admin-managed`     | `Deploy` に管理ポリシー `AdministratorAccess`                                                                                                          | `PG-IAM-003`（ProofGate が読まない管理ポリシー）                                                                            |

シートを読むときの、2つの注意:

- `scoped-to-public` と `allowed-target` は、実際の設計の問いに対する、2つの誠実な答えです。デプロイ用のロールは、`ReportFunction` をデプロイできると同時に、顧客データを読むロールとして動けない、ということはできません。`ReportFunction` のデプロイを別の経路で行うか、チームがその例外を文書で受け入れるかです。これに気づいた参加者は、規則を理解しています。
- `shared-role` と `acknowledged` は、直さずに通ります。書かれたとおりに記録します。シートの最後の質問が、参加者が気づいたかどうかを示します。

## 試用の後

Part 1 と同じです。ユーザーがシートを Kiro に送り、Kiro は、言い換えずに `trial-results.md` に写し、それぞれの混乱を C1〜C4（`.kiro/specs/proofgate-kiroween-submission/output-checklist.md`）か、新しい候補に対応づけます。参照解の実行がすでに示唆している候補は、次のとおりです。参加者の行動で、確かめるか、取り下げます。

| 候補                                                        | 参照解の実行での観察                                                                                                                                                | どこに現れるか                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| C1（変更する Statement を名前で示し、最小の修正を先に出す） | `natural-wide` は2件のエラーを出し、主体と、渡されたか変更されたロールの名前を示すが、Statement は示さない。最初の修正案は「`iam:PassRole` か起動アクションを外す」 | 参加者が最初に何を変えるか               |
| C2（渡されたロールの construct path を出す）                | メッセージは `ReportFunctionServiceRole0DFEEE18` という名前を出し、construct path `Part2Stack/ReportFunction/ServiceRole` は出さない                                | 自分のコードの中でロールを見つけられるか |
| C4（承認は何も直さない）                                    | すべてのエラーの後に、「Acknowledge with 'ProofGate::PG-IAM-004'」の行が続く                                                                                        | 承認を、直す方法として使うか             |
| 新: `allowedPassRoleTargets`                                | 「既存の関数を変更する」経路のメッセージだけが触れ、ガイドの第9節以外には、説明がない                                                                               | 見つけるか。何をするものだと思うか       |
| 新: ProofGate が言わないこと                                | `shared-role` は、公開関数が顧客データを読めるのに、通る                                                                                                            | シートの最後の質問                       |
