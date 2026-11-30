# @proofgate-cdk/extractor

Extracts the IAM roles, trust policies, and inline policies that ProofGate supports from synthesized CloudFormation, and fails closed: an unsupported `Condition`, `NotAction`, `NotResource`, managed policy, or unresolvable expression is never read as safe, and is returned as an `UnsupportedFinding` with its JSON path. You normally use it through `@proofgate-cdk/cdk-plugin`.

```bash
npm install @proofgate-cdk/extractor
```

Source and documentation: https://github.com/mashharuki/proofgate

---

## 日本語

合成済みCloudFormationから、ProofGateが対応するIAMロール、Trust Policy、インラインポリシーをFail Closedで抽出します。

```bash
pnpm add @proofgate-cdk/extractor
```

未対応のCondition、NotAction、NotResource、Managed Policy、解決不能な式は安全とみなさず、`UnsupportedFinding`として返します。通常は`@proofgate-cdk/cdk-plugin`から間接的に利用します。
