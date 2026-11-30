# @proofgate-cdk/core

The TypeScript reference evaluator of ProofGate (`evaluate`) and the generator of the Lean module (`generateLean`). Given a normalized `StackModel`, it lists the privilege-escalation findings and writes the Lean 4 module that checks the same finite model. You normally use it through `@proofgate-cdk/cdk-plugin`.

```bash
npm install @proofgate-cdk/core
```

Source and documentation: https://github.com/mashharuki/proofgate

---

## 日本語

ProofGateのTypeScript参照評価器と、決定的なLeanモジュール生成器を提供します。

```bash
pnpm add @proofgate-cdk/core
```

正規化済み`StackModel`に対して`evaluate`で権限昇格経路を評価し、`generateLean`で同じ有限モデルを検査するLeanコードを生成できます。通常は`@proofgate-cdk/cdk-plugin`から間接的に利用します。
