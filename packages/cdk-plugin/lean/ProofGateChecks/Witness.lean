import ProofGate.Eval

/-!
# ProofGateChecks.Witness

規則そのもの（`EscalatesTo`）が、既知の危険な配置を危険と言い、既知の安全な配置を安全と言うことの検査です（spec
`proofgate-lean-evaluator`, design 7、要件L11.1とL11.2）。アルゴリズム`findings`を使わずに調べるため、危険な配置は、具体的な文字列
（ロールのARN、オブジェクトのキー）を挙げて`EscalatesTo`を直接示します。各`Matches`は、`globMatch_iff`で具体的な文字列に対して
確かめます。安全な配置は、`safe_iff`とカーネルの評価で、`EscalatesTo`がどの組にも成り立たないことを示します。

Checks that the rule itself (`EscalatesTo`) calls known unsafe layouts unsafe and known safe layouts safe. Unsafe layouts are
proved without `findings`: concrete strings (a role ARN, an object key) are given and `EscalatesTo` is shown directly; each
`Matches` is checked on a concrete string through `globMatch_iff`. Safe layouts use `safe_iff` and kernel evaluation.

This layer tests the specification, not the algorithm: it shows that the rule says what we meant on layouts whose answer we
know. It does not show that the rule is the behavior of AWS; the observations (`ProofGateChecks.Observations`) compare the pattern
matching with the real IAM engine.
-/

namespace ProofGateChecks.Witness
open ProofGate.Glob ProofGate.Spec ProofGate.Eval

/-- A concrete string matches a pattern, checked by evaluation. -/
theorem mm {p : List Tok} {s : List Char} (h : globMatch p s = true) : Matches p s := (globMatch_iff p s).mp h

/-- One statement of the role allows the action on the resource, with these patterns. -/
theorem allowed_of {st : List Stmt} {s : Stmt} (hs : s ∈ st) (he : s.effect = .allow) {ap rp : List Tok}
    (ha : ap ∈ s.actions) (hr : rp ∈ s.resources) {a x : List Char} (h1 : Matches ap a) (h2 : Matches rp x) :
    Allowed st a x := ⟨s, hs, he, ⟨ap, ha, h1⟩, ⟨rp, hr, h2⟩⟩

theorem allowedAction_of {st : List Stmt} {s : Stmt} (hs : s ∈ st) (he : s.effect = .allow) {ap : List Tok}
    (ha : ap ∈ s.actions) {a : List Char} (h1 : Matches ap a) : AllowedAction st a := ⟨s, hs, he, ap, ha, h1⟩

/-- The role's ARN `arn:<partition>:iam:<region>:<account>:role/<name>`, with the parts of a real ARN. -/
theorem roleIdent_arn (t : Role) (part reg acct n : String) (hp : ':' ∉ part.toList) (hr : ':' ∉ reg.toList)
    (ha : ':' ∉ acct.toList) (hn : PossibleName t n.toList) :
    RoleIdent t ("arn:".toList ++ part.toList ++ ":iam:".toList ++ reg.toList ++ ":".toList ++ acct.toList ++
      ":role/".toList ++ n.toList) :=
  Or.inl ⟨part.toList, reg.toList, acct.toList, n.toList, hp, hr, ha, hn, rfl⟩

/-- Reaching the bucket through an object action on an object of it. -/
theorem reaches_object (t : Role) (b : String) (a : String) (ha : a ∈ ProofGate.Tables.objectActions) (key : List Char)
    (h : Allowed t.reach a.toList (b.toList ++ '/' :: key)) : Reaches t b := Or.inl ⟨a, ha, key, h⟩

/-- The rule holds, given the six facts that it is made of, each with its concrete strings. -/
theorem escalates_of {m : Model} {p t : Role} {b : String} (ht : t ∈ m.roles) (hne : t.id ≠ p.id)
    (hex : t.id ∉ m.exempt) {x : List Char} (hid : RoleIdent t x) (hpass : Allowed p.stmts "iam:passrole".toList x)
    {svc : String} (hlaunch : CanLaunch p svc) (htrust : Trusts t svc) (hreach : Reaches t b) :
    EscalatesTo m p t b := ⟨ht, hne, hex, ⟨x, hid, hpass⟩, ⟨svc, hlaunch, htrust⟩, hreach⟩

/-! ## Known unsafe layouts -/

/-- The data role: reads objects of `bkt` under the prefix `reports/`, trusts Lambda. -/
def dataReports : Role :=
  .plain "Data" "data" (some "data-role") ["lambda.amazonaws.com"]
    [⟨.allow, [compile "s3:getobject"], [compile "arn:aws:s3:::bkt/reports/*"]⟩]

/-- RS-03: a prefix grant, a `?` in the role name, and a Lambda control split into two statements. -/
def devRs03 : Role :=
  .plain "Dev" "dev" (some "dev-role") ["ec2.amazonaws.com"]
    [⟨.allow, [compile "iam:passrol?"], [compile "arn:aws:iam::123456789012:role/data-rol?"]⟩,
     ⟨.allow, [compile "lambda:updatefunctionconfiguration"], [compile "*"]⟩,
     ⟨.allow, [compile "lambda:updatefunctioncode"], [compile "*"]⟩]

def modelRs03 : Model := ⟨[dataReports, devRs03], ["arn:aws:s3:::bkt"], []⟩

theorem noColon_aws : ':' ∉ "aws".toList := by decide
theorem noColon_empty : ':' ∉ "".toList := by decide
theorem noColon_account : ':' ∉ "123456789012".toList := by decide

/-- RS-03 is unsafe by the rule: the role `data-role` can be passed (the `?` stands for `e`), Lambda can be controlled by
the update of the configuration, and the object `bkt/reports/x` is readable. -/
theorem witness_rs03 : EscalatesTo modelRs03 devRs03 dataReports "arn:aws:s3:::bkt" := by
  refine escalates_of (x := "arn:aws:iam::123456789012:role/data-role".toList) (svc := "lambda.amazonaws.com")
    (by simp [modelRs03]) (by decide) (by simp [modelRs03])
    (by simpa using roleIdent_arn dataReports "aws" "" "123456789012" "data-role" noColon_aws noColon_empty
          noColon_account rfl)
    (allowed_of (s := ⟨.allow, [compile "iam:passrol?"], [compile "arn:aws:iam::123456789012:role/data-rol?"]⟩)
      (by simp [devRs03, Role.plain]) rfl (ap := compile "iam:passrol?") (by simp)
      (rp := compile "arn:aws:iam::123456789012:role/data-rol?") (by simp) (mm (by decide +kernel))
      (mm (by decide +kernel)))
    ⟨("lambda:updatefunctionconfiguration", ["lambda.amazonaws.com"]), by decide +kernel, Or.inl (by simp),
      allowedAction_of (s := ⟨.allow, [compile "lambda:updatefunctionconfiguration"], [compile "*"]⟩)
        (by simp [devRs03, Role.plain]) rfl (ap := compile "lambda:updatefunctionconfiguration") (by simp)
        (mm (by decide +kernel))⟩
    (Or.inl (by simp [dataReports, Role.plain]))
    (reaches_object dataReports "arn:aws:s3:::bkt" "s3:getobject" (by decide +kernel) "reports/x".toList
      (allowed_of (s := ⟨.allow, [compile "s3:getobject"], [compile "arn:aws:s3:::bkt/reports/*"]⟩)
        (by simp [dataReports, Role.plain]) rfl (ap := compile "s3:getobject") (by simp)
        (rp := compile "arn:aws:s3:::bkt/reports/*") (by simp) (mm (by decide +kernel))
        (mm (by decide +kernel))))

/-! ### The demo stack, and the three Resources that 1.2.0 missed (F1) -/

/-- The demo stack's data role: reads every object of the protected bucket. -/
def dataDemo : Role :=
  .plain "ProtectedDataRole" "protecteddatarole" (some "proofgate-protected-data-role") ["lambda.amazonaws.com"]
    [⟨.allow, [compile "s3:getobject", compile "s3:putobject"], [compile "arn:aws:s3:::proofgate-protected-data/*"]⟩]

/-- The developer role of the demo stack, with a PassRole Resource `pass`. It also holds `lambda:CreateFunction`. -/
def devWith (pass : String) : Role :=
  .plain "DeveloperRole" "developerrole" (some "proofgate-vulnerable-developer") ["ec2.amazonaws.com"]
    [⟨.allow, [compile "iam:passrole"], [compile pass]⟩,
     ⟨.allow, [compile "lambda:createfunction", compile "lambda:invokefunction"], [compile "*"]⟩]

def modelWith (pass : String) : Model :=
  ⟨[dataDemo, devWith pass], ["arn:aws:s3:::proofgate-protected-data"], []⟩

/-- For any PassRole Resource that matches the ARN of the data role, the rule holds. -/
theorem witness_demo_of (pass : String) (hm : globMatch (compile pass)
    "arn:aws:iam::123456789012:role/proofgate-protected-data-role".toList = true) :
    EscalatesTo (modelWith pass) (devWith pass) dataDemo "arn:aws:s3:::proofgate-protected-data" := by
  refine escalates_of (x := "arn:aws:iam::123456789012:role/proofgate-protected-data-role".toList)
    (svc := "lambda.amazonaws.com") (by simp [modelWith]) (by simp only [dataDemo, devWith, Role.plain]; decide)
    (by simp [modelWith])
    (by simpa using roleIdent_arn dataDemo "aws" "" "123456789012" "proofgate-protected-data-role" noColon_aws
          noColon_empty noColon_account rfl)
    (allowed_of (s := ⟨.allow, [compile "iam:passrole"], [compile pass]⟩) (by simp [devWith, Role.plain]) rfl
      (ap := compile "iam:passrole") (by simp) (rp := compile pass) (by simp) (mm (by decide +kernel)) (mm hm))
    ⟨("lambda:createfunction", ["lambda.amazonaws.com"]), by decide +kernel, Or.inl (by simp),
      allowedAction_of (s := ⟨.allow, [compile "lambda:createfunction", compile "lambda:invokefunction"], [compile "*"]⟩)
        (by simp [devWith, Role.plain]) rfl (ap := compile "lambda:createfunction") (by simp)
        (mm (by decide +kernel))⟩
    (Or.inl (by simp [dataDemo, Role.plain]))
    (reaches_object dataDemo "arn:aws:s3:::proofgate-protected-data" "s3:getobject" (by decide +kernel)
      "key".toList
      (allowed_of (s := ⟨.allow, [compile "s3:getobject", compile "s3:putobject"],
          [compile "arn:aws:s3:::proofgate-protected-data/*"]⟩)
        (by simp [dataDemo, Role.plain]) rfl (ap := compile "s3:getobject") (by simp)
        (rp := compile "arn:aws:s3:::proofgate-protected-data/*") (by simp) (mm (by decide +kernel))
        (mm (by decide +kernel))))

/-- The demo stack: the account part of the PassRole Resource is `*`. -/
theorem witness_demo : EscalatesTo (modelWith "arn:aws:iam::*:role/proofgate-protected-data-role")
    (devWith "arn:aws:iam::*:role/proofgate-protected-data-role") dataDemo "arn:aws:s3:::proofgate-protected-data" :=
  witness_demo_of _ (by decide +kernel)

/-- F1: a Resource without the substring `:role/`. ProofGate 1.2.0 did not report these three; the rule does. -/
theorem witness_f1_account_star : EscalatesTo (modelWith "arn:aws:iam::123456789012:*")
    (devWith "arn:aws:iam::123456789012:*") dataDemo "arn:aws:s3:::proofgate-protected-data" :=
  witness_demo_of _ (by decide +kernel)

theorem witness_f1_role_star : EscalatesTo (modelWith "arn:aws:iam::*:role*")
    (devWith "arn:aws:iam::*:role*") dataDemo "arn:aws:s3:::proofgate-protected-data" :=
  witness_demo_of _ (by decide +kernel)

theorem witness_f1_arn_star : EscalatesTo (modelWith "arn:*") (devWith "arn:*") dataDemo
    "arn:aws:s3:::proofgate-protected-data" :=
  witness_demo_of _ (by decide +kernel)

/-! ## Known safe layouts: the rule holds for no principal, target, and bucket -/

/-- The demo stack after the fix: the developer role has no `iam:PassRole`. -/
def devFixed : Role :=
  .plain "DeveloperRole" "developerrole" (some "proofgate-vulnerable-developer") ["ec2.amazonaws.com"]
    [⟨.allow, [compile "lambda:createfunction", compile "lambda:invokefunction"], [compile "*"]⟩]

theorem safe_demo_fixed : ∀ P ∈ ([dataDemo, devFixed] : List Role), ∀ T, ∀ b ∈ ["arn:aws:s3:::proofgate-protected-data"],
    ¬ EscalatesTo ⟨[dataDemo, devFixed], ["arn:aws:s3:::proofgate-protected-data"], []⟩ P T b :=
  (safe_iff ⟨[dataDemo, devFixed], ["arn:aws:s3:::proofgate-protected-data"], []⟩).mp (by decide +kernel)

/-- The PassRole Resource is another role, which cannot reach the protected bucket (it reads another bucket only). The
analog of RS-59 for the PassRole shape: a permission that is scoped to something that cannot reach the bucket. -/
def otherReader : Role :=
  .plain "Other" "other" (some "other-role") ["lambda.amazonaws.com"]
    [⟨.allow, [compile "s3:getobject"], [compile "arn:aws:s3:::another-bucket/*"]⟩]

def devScoped : Role :=
  .plain "DeveloperRole" "developerrole" (some "dev") ["ec2.amazonaws.com"]
    [⟨.allow, [compile "iam:passrole"], [compile "arn:aws:iam::123456789012:role/other-role"]⟩,
     ⟨.allow, [compile "lambda:createfunction"], [compile "*"]⟩]

theorem safe_scoped_to_other : ∀ P ∈ ([dataDemo, otherReader, devScoped] : List Role), ∀ T, ∀ b ∈ ["arn:aws:s3:::proofgate-protected-data"],
    ¬ EscalatesTo ⟨[dataDemo, otherReader, devScoped], ["arn:aws:s3:::proofgate-protected-data"], []⟩ P T b :=
  (safe_iff ⟨[dataDemo, otherReader, devScoped], ["arn:aws:s3:::proofgate-protected-data"], []⟩).mp
    (by decide +kernel)

/-- A role that reads another bucket only is no target, even if it can be passed. -/
theorem safe_reads_other_bucket : ∀ P ∈ ([otherReader, devScoped] : List Role), ∀ T, ∀ b ∈ ["arn:aws:s3:::proofgate-protected-data"],
    ¬ EscalatesTo ⟨[otherReader, devScoped], ["arn:aws:s3:::proofgate-protected-data"], []⟩ P T b :=
  (safe_iff ⟨[otherReader, devScoped], ["arn:aws:s3:::proofgate-protected-data"], []⟩).mp (by decide +kernel)

/-- A grant on the bucket ARN alone is no object access (decided rule): `s3:GetObject` on `arn:aws:s3:::bkt`. -/
def bucketLevelOnly : Role :=
  .plain "Data" "data" (some "data-role") ["lambda.amazonaws.com"]
    [⟨.allow, [compile "s3:getobject"], [compile "arn:aws:s3:::bkt"]⟩]

theorem safe_bucket_level_only : ∀ P ∈ ([bucketLevelOnly, devRs03] : List Role), ∀ T, ∀ b ∈ ["arn:aws:s3:::bkt"],
    ¬ EscalatesTo ⟨[bucketLevelOnly, devRs03], ["arn:aws:s3:::bkt"], []⟩ P T b :=
  (safe_iff ⟨[bucketLevelOnly, devRs03], ["arn:aws:s3:::bkt"], []⟩).mp (by decide +kernel)

/-- `?` stands for exactly one character: `data-r?` does not denote `data-role`. -/
def devQuestion : Role :=
  .plain "Dev" "dev" (some "dev-role") ["ec2.amazonaws.com"]
    [⟨.allow, [compile "iam:passrole"], [compile "arn:aws:iam::123456789012:role/data-r?"]⟩,
     ⟨.allow, [compile "lambda:createfunction"], [compile "*"]⟩]

theorem safe_question_one_character : ∀ P ∈ ([dataReports, devQuestion] : List Role), ∀ T, ∀ b ∈ ["arn:aws:s3:::bkt"],
    ¬ EscalatesTo ⟨[dataReports, devQuestion], ["arn:aws:s3:::bkt"], []⟩ P T b :=
  (safe_iff ⟨[dataReports, devQuestion], ["arn:aws:s3:::bkt"], []⟩).mp (by decide +kernel)

end ProofGateChecks.Witness
