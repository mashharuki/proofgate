# @proofgate-cdk/model

The intermediate model that ProofGate passes between TypeScript and Lean (`StackModel`, `RoleModel`, `ProofGateConfig`, and others). It does not depend on CDK. You normally use it through `@proofgate-cdk/cdk-plugin`; import it directly if you write your own extractor or checker.

```bash
npm install @proofgate-cdk/model
```

Source and documentation: https://github.com/mashharuki/proofgate

---

## 日本語

ProofGateがCloudFormation IAMをTypeScriptとLeanの間で受け渡すための、CDK非依存の中間モデルです。

通常は`@proofgate-cdk/cdk-plugin`から間接的に利用します。独自Extractorや検証ツールを実装する場合に、`StackModel`、`RoleModel`、`ProofGateConfig`などを直接importできます。

```bash
pnpm add @proofgate-cdk/model
```

対応範囲と信頼境界は、[ProofGateリポジトリ](https://github.com/mashharuki/proofgate)のドキュメントを参照してください。
