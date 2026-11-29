# Security rules

## Fail Closed

Any doubt means rejection. Never turn an unknown into "safe".

- Unsupported syntax (`Condition`, `NotAction`, `NotResource`, intrinsic functions, managed policies, unknown IAM resource types) reports `PG-IAM-003`.
- An empty `protectedBucketArns` is rejected, because the proof would be vacuous.
- A template with IAM resources but no role, or with roles but no supported statement, is rejected before proof generation. A template with no `AWS::IAM::` resource at all is accepted with an empty model and neither the evaluator nor Lean runs (spec `proofgate-brushup`, Step 3); nested stacks, `Transform`, `Fn::Transform`, and `AWS::Serverless::` resources stay rejected.
- A Lambda function, CodeBuild project, or state machine whose role cannot be identified (parameter, import, role outside the template), and that a principal can change with an action of `implicit-actions.ts`, is rejected with `PG-IAM-003` (`unknownRoleFindings`).
- A role that can be passed, reaches a protected bucket, and trusts a service that appears in no value of the launch table is rejected with `PG-IAM-003` (`unknownTrustFindings`).
- An unreadable template, or a Lean or Lake execution failure, reports `PG-IAM-003`.
- A Lean failure to run is not the same as Lean rejecting the theorem. Only the explicit markers `PROOFGATE_SAFE` and `PROOFGATE_UNSAFE` count as decisions, and only with Lean's exit code 0, a `PROOFGATE_METHOD` line, and a list of findings equal to the TypeScript list. A marker with a non-zero exit code is `PG-IAM-003` (both lists in the message). A model that cannot be written as a Lean module (a lone surrogate; protected ARNs with and without a wildcard mixed together with a `_generated_` Resource) is `PG-IAM-003`.
- Do not add a code path that skips verification or downgrades an error to a warning.

## TypeScript and Lean must agree

`evaluate` in `core` and the Lean `findings` must give the same list of `PG-IAM-004` PassRole findings for every model (and the same verdict for the other two shapes). Lean proves `findings` equal to the rule `EscalatesTo` over request strings (`findings_iff`); each stack's certificate checks that Lean's list equals the TypeScript list. If they disagree, `ProofGateValidator` fails closed with `PG-IAM-003` and names both lists. Changes to the evaluator, the generator, or the Lean core need tests that exercise both sides, and a change to `Spec.lean` or `Eval.lean` must keep `findings_iff` proved (no `sorry`).
- The certificate is checked by the Lean kernel (`decide +kernel`). Only these use `native_decide`, and then the Lean compiler is trusted: a template with an Allow action pattern that has a wildcard in its service part (before the first `:`, other than `*` alone); a template with more than 24 passable pairs of roles (`KERNEL_PASSABLE_PAIR_LIMIT` in `core`, from measurements); and a template whose kernel check exceeded its time limit (60 s) and was re-checked. The plugin states the method in the terminal and in the report. Do not add another use of `native_decide`.
- A Lean run has a time limit (kernel 60 s, `native_decide` 300 s). A run that exceeds it is stopped (the plugin starts `lean` itself, because stopping `lake` leaves `lean` running) and the stack is `PG-IAM-003`, never safe or unsafe. Do not remove the limit.

## Matching rules that are decided

- S3 access means: the Resource denotes a set of ARNs that intersects the object set of the protected bucket (`<bucket>/` plus any key). A prefix (`bucket/reports/*`), a single object, a bucket wildcard that can match the bucket, and `arn:aws:s3:::*` count. A bucket-level ARN alone does not, and neither does a different bucket.
- `?` is a single-character wildcard and `*` matches any length, in Actions and Resources.
- An IAM policy variable (`${aws:username}` and similar) in a Resource string is not evaluated. The Statement is rejected as unsupported with `PG-IAM-003`, and no partial model is returned. A Resource that is already an intrinsic keeps its existing findings. This rejects more input than before and has no opt-out.
- Kept on purpose as conservative over-approximations (they only add findings): Resource ARN matching ignores letter case (IAM is case-sensitive: checked with `SimulateCustomPolicy` on 2026-11-21), trust principal `*` counts as assumable by every launch service, the 23 launch-table entries without an `iam:PassedToService` value count for any service, every write or permission-management action of an operation that authorizes `iam:PassRole` counts as a launch action, a Logical ID or bare role name in `iam:PassRole` Resource counts, and Deny statements are ignored.
- An `iam:PassRole` Resource counts when it may denote the target role's ARN, by intersection with `arn:<p>:iam:<r>:<a>:role/<name>` where the partition, region, and account are runs without a colon (spec `proofgate-lean-evaluator`, L0, F1, 2026-11-28). Up to 1.2.0 a Resource without the substring `:role/` never counted, which missed paths that IAM allows. A role without `RoleName` is its opaque name, or an unknown name without a colon that only a wildcard in the name part can meet. A Resource whose account part holds a colon does not count (decision S3, approved by the user on 2026-11-27): this relies on the extractor rejecting role paths other than `/`.
- For the paths without `iam:PassRole`, a Resource pattern is matched against the ARN of the resource with the partition, region, and account read as runs without a colon (a `*` of the pattern may stand for a colon, an ordinary `*` on the ARN side would meet every resource). A bare logical ID or name is not counted (IAM rejects a Resource that is not an ARN). The table of actions (`packages/core/src/implicit-actions.ts`) is hand-written and every entry needs a source; the second operation that runs the new code is not required (over-approximation).
- A `*` and a `?` may stand for a colon anywhere in an ARN. This is **not** an over-approximation: IAM does exactly this (observed with `SimulateCustomPolicy`, `tests/pbt/aws-observations*.json`). The independent oracle read it differently until 2026-11-21 and was corrected; it now agrees with all 58 observations.
- `PG-IAM-005` (roles that change IAM themselves) matches role ARNs like the paths without `iam:PassRole` (opaque name for an unnamed role, no bare names, no colon in partition, region, and account). A self-grant and a creation grant count as reaching every protected bucket. In a creation grant the two Resources are intersected as plain patterns: a role `Path` may contain a colon (IAM API Reference, CreateRole), so a pattern `*` may stand for a colon there (RS-70). A role in `allowedPolicyWriters` is excluded from all three shapes; `allowedPassRoleTargets` excludes the target of a take-over.
- `Fn::Select` of a literal list, or of a `Fn::Split`, in a `Resource` is read (2026-11-29, approved by the user after the scale evaluation found that `EcsRunTask` made CDK write it and the whole stack was `PG-IAM-003`). A known value is split exactly; the ARN of a task definition (`Ref` of `AWS::ECS::TaskDefinition`) is split with its unknown parts kept as `*`; a part of any other unknown value is read as `*` (a larger set: it only adds findings); a parameter, an index out of range, an empty delimiter, and a `Fn::Split` alone are rejected as before. It accepts templates that were rejected, so it needed the approval that this rule asks for.
- Any change to these rules must keep the corrections one-directional: it may add findings or rejections. Turning an unsafe verdict into safe, or accepting what `PG-IAM-003` rejects, needs the user's approval.

## Trust boundary

Trusted: the extractor, the input normalization in TypeScript (lowercase, regional service principals, bucket ARNs; listed in `ProofGate/Spec.lean`), the AWS tables, the Lean generator (it writes the model), the pinned Lean toolchain and kernel, the rule `EscalatesTo` itself (our model of IAM, compared with 58 observations of the real engine), and the assumption that the synthesized template matches what is deployed. The Booleans of the two other shapes are computed by TypeScript.

Not modeled: SCPs, permissions boundaries, session policies, resource policies, explicit-deny interplay, transitive role assumption, cross-stack and cross-account references, `iam:PassedToService` and other conditions, drift after deploy.

Lean proves that its computation equals the rule over request strings, for every model, and checks each stack against the TypeScript list. Do not claim that it proves the extractor, the generator, the normalization, or AWS IAM semantics, and do not say that Lean "independently" proves a stack safe: the model comes from TypeScript. Docs and demo text must keep that wording accurate.
- Role `Path` is `/` only (the extractor rejects others). `RoleIdent` in `Spec.lean` relies on it.
- Policy strings contain no U+0000 (the extractor rejects it). The unknown name of an unnamed role is modeled with it.

## Hygiene

- Generated Lean is written to a temp directory and removed afterward.
- Shell calls use argument arrays, never string interpolation of template content.
- No credentials, tokens, or credit codes in files, logs, or fixtures. MCP settings must not hold secrets.
