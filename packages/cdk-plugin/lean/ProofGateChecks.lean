import ProofGateChecks.Legacy
import ProofGateChecks.Witness
import ProofGateChecks.Observations
/-!
# ProofGateChecks
製品の実行には要らない、仕様の検査です。以前の実装への反例（`Legacy`）と、既知の配置への証人（`Witness`）と、IAMエンジンの観測（`Observations`）です。`lake build`は
これも検査しますが、プラグインは`lake build ProofGate`だけを使います（初回のビルドを短くするためです）。
Checks of the specification that a run of the product does not need: counterexamples to earlier implementations (`Legacy`)
witnesses for known layouts (`Witness`), and the observations of the real IAM engine (`Observations`). `lake build` checks them too; the plugin builds only `lake build ProofGate`,
which keeps the first build short.
-/
