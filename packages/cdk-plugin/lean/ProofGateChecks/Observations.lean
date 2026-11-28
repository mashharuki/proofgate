import ProofGate.Eval

/-!
# ProofGateChecks.Observations

IAMポリシーエンジンの観測（`iam:SimulateCustomPolicy`、2026-11-21）を、Leanの定理にしたものです。`scripts/lean-observations.mjs`が
`tests/pbt/aws-observations*.json`から書き出します。手で直さないでください。各定理は、モデルの読み方（小文字にしたパターンと値）で
述べます。AWSと逆の答えになる行は、名前に`_deviation`が付き、理由が書かれています。

The observations of the real IAM policy engine (`iam:SimulateCustomPolicy`, 2026-11-21) as Lean theorems, written by
`scripts/lean-observations.mjs` from `tests/pbt/aws-observations*.json`. Do not edit by hand. Each theorem is stated as the
model reads the row (lowercase pattern and value). A row where the model answers the opposite of AWS has `_deviation` in
its name and the reason in its comment.

These theorems show that the matching of the model agrees with the real engine on the observed rows, apart from the listed
deviations. They do not show that the model agrees with AWS on other inputs.
-/

namespace ProofGateChecks.Observations
open ProofGate.Glob ProofGate.Spec ProofGate.Eval

theorem allowed_true {ap rp : List Tok} {a x : List Char} (h1 : globMatch ap a = true) (h2 : globMatch rp x = true) :
    Allowed [⟨.allow, [ap], [rp]⟩] a x :=
  ⟨_, List.mem_singleton_self _, rfl, ⟨ap, List.mem_singleton_self _, (globMatch_iff _ _).mp h1⟩,
    ⟨rp, List.mem_singleton_self _, (globMatch_iff _ _).mp h2⟩⟩

theorem not_allowed_resource {ap rp : List Tok} {a x : List Char} (h : globMatch rp x = false) :
    ¬ Allowed [⟨.allow, [ap], [rp]⟩] a x := by
  rintro ⟨s, hs, _, _, rp', hr, hm⟩
  rw [List.mem_singleton] at hs
  subst hs
  rw [List.mem_singleton] at hr
  subst hr
  have := (globMatch_iff _ _).mpr hm
  simp_all

theorem not_allowed_action {ap rp : List Tok} {a x : List Char} (h : globMatch ap a = false) :
    ¬ Allowed [⟨.allow, [ap], [rp]⟩] a x := by
  rintro ⟨s, hs, _, ⟨ap', ha, hm⟩, _⟩
  rw [List.mem_singleton] at hs
  subst hs
  rw [List.mem_singleton] at ha
  subst ha
  have := (globMatch_iff _ _).mpr hm
  simp_all

/-- A role with this (lowercase) name, which nothing else needs. -/
def dataNamed (name : String) : Role := .plain "Data" "data" (some name) [] []

/-- The principal of a PassRole row: it may pass the roles that the (lowercase) pattern denotes. -/
def devPass (pattern : String) : Role :=
  .plain "Dev" "dev" (some "dev-role") [] [⟨.allow, [compile "iam:passrole"], [compile pattern]⟩]

/-- R01: Allow on arn:aws:s3:::b/*, request arn:aws:s3:::b/key. AWS: allowed. -/
theorem obs_R01 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/key".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R02: Allow on arn:aws:s3:::b/*, request arn:aws:s3:::b. AWS: implicitDeny. -/
theorem obs_R02 :
    ¬ Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/*"]⟩] "s3:getobject".toList "arn:aws:s3:::b".toList :=
  not_allowed_resource (by decide +kernel)

/-- R03: Allow on arn:aws:s3:::b*, request arn:aws:s3:::b/key. AWS: allowed. -/
theorem obs_R03 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/key".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R04: Allow on arn:aws:s3:::*, request arn:aws:s3:::b/key. AWS: allowed. -/
theorem obs_R04 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/key".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R05: Allow on arn:aws:s3:::B/*, request arn:aws:s3:::b/key. AWS: implicitDeny. Model: allowed (known deviation: AWS is case-sensitive: `B` does not match `b`. The model lowercases patterns (S1).) -/
theorem obs_R05_deviation :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/key".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R06: Allow on arn:aws:s3:::b/KEY, request arn:aws:s3:::b/key. AWS: implicitDeny. Model: allowed (known deviation: AWS is case-sensitive: `KEY` does not match `key`. The model lowercases patterns (S1).) -/
theorem obs_R06_deviation :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/key"]⟩] "s3:getobject".toList "arn:aws:s3:::b/key".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R07: Allow on arn:aws:s3:::?/*, request arn:aws:s3:::b/key. AWS: allowed. -/
theorem obs_R07 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::?/*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/key".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R08: Allow on arn:aws:s3:::??/*, request arn:aws:s3:::b/key. AWS: implicitDeny. -/
theorem obs_R08 :
    ¬ Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::??/*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/key".toList :=
  not_allowed_resource (by decide +kernel)

/-- R13: Allow on arn:aws:s3:*b/k, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_R13 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:*b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R14: Allow on arn:aws:s3:::b/k*, request arn:aws:s3:::b/k:x. AWS: allowed. -/
theorem obs_R14 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/k*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k:x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R15: Allow on arn:aws:s3:*, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_R15 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R16: Allow on arn:aws:s3:*:b/k, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_R16 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:*:b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R17: Allow on ARN:AWS:S3:::b/k, request arn:aws:s3:::b/k. AWS: implicitDeny. Model: allowed (known deviation: AWS is case-sensitive: `ARN:AWS:S3:::b/k` does not match. The model lowercases patterns (S1).) -/
theorem obs_R17_deviation :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R18: Allow on *, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_R18 :
    Allowed [⟨.allow, [compile "*"], [compile "*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R19: Allow on arn:aws:s3:::b/k, request arn:aws:s3:::b/k/. AWS: implicitDeny. -/
theorem obs_R19 :
    ¬ Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k/".toList :=
  not_allowed_resource (by decide +kernel)

/-- R20: Allow on arn:aws:s3:::pro*-bucket/*, request arn:aws:s3:::protected-bucket/k. AWS: allowed. -/
theorem obs_R20 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::pro*-bucket/*"]⟩] "s3:getobject".toList "arn:aws:s3:::protected-bucket/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- R21: Allow on arn:aws:s3:::*bucket/*, request arn:aws:s3:::protected-bucket/k. AWS: allowed. -/
theorem obs_R21 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::*bucket/*"]⟩] "s3:getobject".toList "arn:aws:s3:::protected-bucket/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P01: Allow on arn:aws:iam::*:role/*, request arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem obs_P01 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::*:role/*"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P02: Allow on arn:aws:iam::*:role/*, request arn:aws:iam::123456789012:role/p/x. AWS: allowed. -/
theorem obs_P02 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::*:role/*"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/p/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P03: Allow on arn:aws:iam::*:role/x, request arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem obs_P03 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::*:role/x"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P04: Allow on arn:*:iam::*:role/x, request arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem obs_P04 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:*:iam::*:role/x"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P05: Allow on arn:*:iam::*:role/x, request arn:aws-cn:iam::123456789012:role/x. AWS: allowed. -/
theorem obs_P05 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:*:iam::*:role/x"]⟩] "s3:getobject".toList "arn:aws-cn:iam::123456789012:role/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P06: Allow on arn:aws:iam::*:role/data-*, request arn:aws:iam::123456789012:role/data-role. AWS: allowed. -/
theorem obs_P06 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::*:role/data-*"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/data-role".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P07: Allow on arn:aws:iam::*:role/Data-*, request arn:aws:iam::123456789012:role/data-role. AWS: implicitDeny. Model: allowed (known deviation: AWS is case-sensitive: `Data-*` does not match `data-role`. The model lowercases patterns (S1).) -/
theorem obs_P07_deviation :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::*:role/data-*"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/data-role".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P08: Allow on arn:aws:iam::123456789012:role/data-rol?, request arn:aws:iam::123456789012:role/data-role. AWS: allowed. -/
theorem obs_P08 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::123456789012:role/data-rol?"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/data-role".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P09: Allow on arn:aws:iam::123456789012:role/x, request arn:aws:iam::210987654321:role/x. AWS: implicitDeny. -/
theorem obs_P09 :
    ¬ Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::123456789012:role/x"]⟩] "s3:getobject".toList "arn:aws:iam::210987654321:role/x".toList :=
  not_allowed_resource (by decide +kernel)

/-- P10: Allow on arn:aws:iam::*:role*, request arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem obs_P10 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::*:role*"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P11: Allow on arn:aws:iam:*role/x, request arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem obs_P11 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam:*role/x"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P12: Allow on x, request arn:aws:iam::123456789012:role/x. AWS: implicitDeny. -/
theorem obs_P12 :
    ¬ Allowed [⟨.allow, [compile "*"], [compile "x"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/x".toList :=
  not_allowed_resource (by decide +kernel)

/-- P13: Allow on arn:aws:iam::123456789012:role/x*, request arn:aws:iam::123456789012:role/xyz. AWS: allowed. -/
theorem obs_P13 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:iam::123456789012:role/x*"]⟩] "s3:getobject".toList "arn:aws:iam::123456789012:role/xyz".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- P14: Allow on arn:aws*, request arn:aws-cn:iam::123456789012:role/x. AWS: allowed. -/
theorem obs_P14 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws*"]⟩] "s3:getobject".toList "arn:aws-cn:iam::123456789012:role/x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q01: Allow on arn:aws:s3:?b/k, request arn:aws:s3:::b/k. AWS: implicitDeny. -/
theorem obs_Q01 :
    ¬ Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:?b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  not_allowed_resource (by decide +kernel)

/-- Q02: Allow on arn:aws:s3:::?/k, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_Q02 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::?/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q03: Allow on arn:aws:s3:::b/k?x, request arn:aws:s3:::b/k:x. AWS: allowed. -/
theorem obs_Q03 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/k?x"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k:x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q04: Allow on arn:aws:s3:::b/k?, request arn:aws:s3:::b/k:. AWS: allowed. -/
theorem obs_Q04 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/k?"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k:".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q05: Allow on arn:aws:s3:?:b/k, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_Q05 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:?:b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q06: Allow on arn:aws:s3:*:*:b/k, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_Q06 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:*:*:b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q07: Allow on arn:aws:s3:*:b/k, request arn:aws:s3:us-east-1:123:b/k. AWS: allowed. -/
theorem obs_Q07 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:*:b/k"]⟩] "s3:getobject".toList "arn:aws:s3:us-east-1:123:b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q08: Allow on arn:aws:*:b/k, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_Q08 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:*:b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q09: Allow on arn:aws:*b/k, request arn:aws:s3:::b/k. AWS: allowed. -/
theorem obs_Q09 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:*b/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q10: Allow on arn:aws:s3:::b*/k, request arn:aws:s3:::b:x/k. AWS: allowed. -/
theorem obs_Q10 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b*/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b:x/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q11: Allow on arn:aws:s3:::*/k, request arn:aws:s3:::b:x/k. AWS: allowed. -/
theorem obs_Q11 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::*/k"]⟩] "s3:getobject".toList "arn:aws:s3:::b:x/k".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q12: Allow on arn:aws:s3:::?*, request arn:aws:s3:::b:x. AWS: allowed. -/
theorem obs_Q12 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::?*"]⟩] "s3:getobject".toList "arn:aws:s3:::b:x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q13: Allow on arn:aws:s3:::b/*, request arn:aws:s3:::b/k:x:y. AWS: allowed. -/
theorem obs_Q13 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/*"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k:x:y".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- Q14: Allow on arn:aws:s3:::b/k??, request arn:aws:s3:::b/k::. AWS: allowed. -/
theorem obs_Q14 :
    Allowed [⟨.allow, [compile "*"], [compile "arn:aws:s3:::b/k??"]⟩] "s3:getobject".toList "arn:aws:s3:::b/k::".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A01: Allow s3:Get* on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A01 :
    Allowed [⟨.allow, [compile "s3:get*"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A02: Allow s3:get* on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A02 :
    Allowed [⟨.allow, [compile "s3:get*"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A03: Allow S3:GETOBJECT on *, request s3:getobject. AWS: allowed. -/
theorem obs_A03 :
    Allowed [⟨.allow, [compile "s3:getobject"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A04: Allow s3:?etObject on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A04 :
    Allowed [⟨.allow, [compile "s3:?etobject"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A05: Allow s3:*Object on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A05 :
    Allowed [⟨.allow, [compile "s3:*object"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A06: Allow s3:Put* on *, request s3:PutBucketPolicy. AWS: allowed. -/
theorem obs_A06 :
    Allowed [⟨.allow, [compile "s3:put*"], [compile "*"]⟩] "s3:putbucketpolicy".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A07: Allow * on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A07 :
    Allowed [⟨.allow, [compile "*"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A08: Allow s3:G?t* on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A08 :
    Allowed [⟨.allow, [compile "s3:g?t*"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A09: Allow s3:GetObject? on *, request s3:GetObject. AWS: implicitDeny. -/
theorem obs_A09 :
    ¬ Allowed [⟨.allow, [compile "s3:getobject?"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  not_allowed_action (by decide +kernel)

/-- A10: Allow s3:GetObjec on *, request s3:GetObject. AWS: implicitDeny. -/
theorem obs_A10 :
    ¬ Allowed [⟨.allow, [compile "s3:getobjec"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  not_allowed_action (by decide +kernel)

/-- A11: Allow s3:* on *, request dynamodb:GetItem. AWS: implicitDeny. -/
theorem obs_A11 :
    ¬ Allowed [⟨.allow, [compile "s3:*"], [compile "*"]⟩] "dynamodb:getitem".toList "x".toList :=
  not_allowed_action (by decide +kernel)

/-- A12: Allow *:GetObject on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A12 :
    Allowed [⟨.allow, [compile "*:getobject"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-- A13: Allow s3* on *, request s3:GetObject. AWS: allowed. -/
theorem obs_A13 :
    Allowed [⟨.allow, [compile "s3*"], [compile "*"]⟩] "s3:getobject".toList "x".toList :=
  allowed_true (by decide +kernel) (by decide +kernel)

/-! ## The PassRole rows against `RoleIdent` (the gap that hid F1) -/

/-- P01: PassRole on arn:aws:iam::*:role/* for arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem pass_P01 :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:aws:iam::*:role/*").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::*:role/*") (dataNamed "x")).mp (by decide +kernel)

/-- P03: PassRole on arn:aws:iam::*:role/x for arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem pass_P03 :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:aws:iam::*:role/x").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::*:role/x") (dataNamed "x")).mp (by decide +kernel)

/-- P04: PassRole on arn:*:iam::*:role/x for arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem pass_P04 :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:*:iam::*:role/x").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:*:iam::*:role/x") (dataNamed "x")).mp (by decide +kernel)

/-- P05: PassRole on arn:*:iam::*:role/x for arn:aws-cn:iam::123456789012:role/x. AWS: allowed. -/
theorem pass_P05 :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:*:iam::*:role/x").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:*:iam::*:role/x") (dataNamed "x")).mp (by decide +kernel)

/-- P06: PassRole on arn:aws:iam::*:role/data-* for arn:aws:iam::123456789012:role/data-role. AWS: allowed. -/
theorem pass_P06 :
    ∃ x, RoleIdent (dataNamed "data-role") x ∧
      Allowed (devPass "arn:aws:iam::*:role/data-*").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::*:role/data-*") (dataNamed "data-role")).mp (by decide +kernel)

/-- P07: PassRole on arn:aws:iam::*:role/Data-* for arn:aws:iam::123456789012:role/data-role. AWS: implicitDeny. Model: allowed (known deviation: AWS is case-sensitive: `Data-*` does not match `data-role`. The model lowercases patterns (S1).) -/
theorem pass_P07_deviation :
    ∃ x, RoleIdent (dataNamed "data-role") x ∧
      Allowed (devPass "arn:aws:iam::*:role/data-*").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::*:role/data-*") (dataNamed "data-role")).mp (by decide +kernel)

/-- P08: PassRole on arn:aws:iam::123456789012:role/data-rol? for arn:aws:iam::123456789012:role/data-role. AWS: allowed. -/
theorem pass_P08 :
    ∃ x, RoleIdent (dataNamed "data-role") x ∧
      Allowed (devPass "arn:aws:iam::123456789012:role/data-rol?").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::123456789012:role/data-rol?") (dataNamed "data-role")).mp (by decide +kernel)

/-- P09: PassRole on arn:aws:iam::123456789012:role/x for arn:aws:iam::210987654321:role/x. AWS: implicitDeny. Model: allowed (known deviation: The account of a role is not known at synthesis, so a Resource with a literal account counts for every account.) -/
theorem pass_P09_deviation :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:aws:iam::123456789012:role/x").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::123456789012:role/x") (dataNamed "x")).mp (by decide +kernel)

/-- P10: PassRole on arn:aws:iam::*:role* for arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem pass_P10 :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:aws:iam::*:role*").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::*:role*") (dataNamed "x")).mp (by decide +kernel)

/-- P11: PassRole on arn:aws:iam:*role/x for arn:aws:iam::123456789012:role/x. AWS: allowed. -/
theorem pass_P11 :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:aws:iam:*role/x").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam:*role/x") (dataNamed "x")).mp (by decide +kernel)

/-- P12: PassRole on x for arn:aws:iam::123456789012:role/x. AWS: implicitDeny. Model: allowed (known deviation: A bare role name in a Resource counts (IAM rejects it; decided over-approximation).) -/
theorem pass_P12_deviation :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "x").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "x") (dataNamed "x")).mp (by decide +kernel)

/-- P13: PassRole on arn:aws:iam::123456789012:role/x* for arn:aws:iam::123456789012:role/xyz. AWS: allowed. -/
theorem pass_P13 :
    ∃ x, RoleIdent (dataNamed "xyz") x ∧
      Allowed (devPass "arn:aws:iam::123456789012:role/x*").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws:iam::123456789012:role/x*") (dataNamed "xyz")).mp (by decide +kernel)

/-- P14: PassRole on arn:aws* for arn:aws-cn:iam::123456789012:role/x. AWS: allowed. -/
theorem pass_P14 :
    ∃ x, RoleIdent (dataNamed "x") x ∧
      Allowed (devPass "arn:aws*").stmts "iam:passrole".toList x :=
  (passB_iff (devPass "arn:aws*") (dataNamed "x")).mp (by decide +kernel)

end ProofGateChecks.Observations
