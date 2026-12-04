# Brush-up plan: Devpost text and the landing site (2026-12-04)

Written on 2026-12-04 11:40 JST, at the user's request. The deadline is Dec 4, 2026, 2:00 PM Pacific (Dec 5, 07:00 JST), so about 19 hours remain. Nothing in this file has been applied: no Devpost field, site page, README, or slide was changed by writing it. The Devpost text can only be edited by the user.

## 1. What is wrong today

The Devpost page and the site were written for 1.3.2 on 2026-11-29. `main` has moved since then (PR #87 to #90). Three kinds of problems, ranked by how much they cost.

### A. Statements that are now wrong or stale (must fix)

| Where                                    | Text today                                                                     | Fact on `main` (counted 2026-12-04)                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Devpost, "Accomplishments"               | "Validation using 84 realistic CDK stacks"                                     | 113 Patterns (84 until 1.3.2)                                                                                                                     |
| Devpost, "Accomplishments"               | "60 of the 91 ... paths"                                                       | 78 of 91 on `main`; 60 only in the npm 1.3.2                                                                                                      |
| Site `index.js`, "How it was checked"    | "84", "60 of 91"                                                               | the same                                                                                                                                          |
| Site `index.js`, "Findings"              | three rows (004, 005, 003)                                                     | four rules on `main` (006 added)                                                                                                                  |
| Site `how-it-works.md`, `limits.md`      | "60 of 91", "46 of the 47 that pass a role"                                    | 78 of 91                                                                                                                                          |
| Site `limits.md` and `index.js` "Limits" | "Not modeled: ... resource policies, ... conditions, ... IAM users and groups" | a public bucket policy and a Cognito guest role are now checked; conditions are rejected, not evaluated; the credentials of IAM users are checked |
| Devpost, "What's next"                   | "Extending protection beyond S3", "Supporting IAM Conditions"                  | still true, but it does not say what grew after submission                                                                                        |

### B. A mismatch the judges can see (must decide)

The npm package is **1.3.2** and the site, the video, the Codespace, and the CI demo all show 1.3.2. `main` has four more rules' worth of behavior that is **not on npm** (the user decided not to publish). If the Devpost text says "78 of 91" or "PG-IAM-006" without saying "in `main`, not on npm", a judge who installs from npm will not see it, and the text will look like an overclaim. Every new number needs the words "on `main`" next to it.

Two choices (decide first, everything else follows):

1. **Keep the submission on 1.3.2 and add a clearly marked "after submission" block** (recommended). The main text stays true for what a judge can install; a short block says what `main` adds. No risk of a false claim, no release work.
2. **Publish 1.4.0 and move everything to it.** Then the site, the video end card, the Codespace default, the CI "published npm version" demo, and the CHANGELOG must all change at once. The user said not to publish; at this hour it also touches the video (2 min 33 s, already uploaded, shows 1.3.2). Not recommended.

### C. Missed chances (should fix if time allows)

- The Kiroween judging cares about how Kiro was used. The Devpost text says "Kiro IDE throughout ... spec-driven development, steering, agent hooks, MCP servers, and research sub-agents" but gives no concrete result. The repository has 10 specs, 157 rows of a Kiro usage log, and a record of Kiro stopping at checkpoints. One concrete example is worth more than the list.
- The strongest honest story is not "formally verified". It is that the predictions committed before each run found our own mistakes: RS-98 (a wrong prediction), RS-104, RS-106, RS-107, RS-111 (gaps of our implementation), and 532 missed paths in an early version. The Devpost text mentions defects but not this loop, which is the thing a reader can check in the repository.
- "A formally verified security tool" in the tagline and "Its findings are verified using Lean 4" overstate the claim for readers who stop there. For the `iam:PassRole` shape Lean computes the findings and a theorem ties them to a rule; for the other shapes Lean checks Booleans that TypeScript computes. The page says this further down, but the first line is what is read. This is the most likely thing for a careful judge to hold against the project.

## 2. Principles for every new sentence

1. Every number comes from a file in the repository or a command run today, and the sentence names which (no remembered numbers: the README had "84" for the count after RS-84).
2. Anything that is only on `main` says "on `main`" or "after 1.3.2".
3. "Verified" and "proved" are used only for what Lean proves: the equality of its computation with the rule for the `iam:PassRole` shape. The model, the normalization, and the rule itself are trusted.
4. Keep the wording one-directional like the product: say what is covered and what is rejected; do not say "secure".

## 3. Proposed work, in order of value per hour

Times are for the work and a check; the user pastes into Devpost.

| #   | Work                                                                                                                                                               | Who                      | Time   | Output                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ | ------ | ----------------------------------------------------------------------------------------- |
| 1   | Decide choice B-1 or B-2                                                                                                                                           | user                     | 5 min  | a decision                                                                                |
| 2   | Devpost: write the replacement text for the fields "Elevator pitch", "What it does", "Accomplishments", "What's next", plus a new "After the submission" paragraph | Kiro writes, user pastes | 60 min | `docs/submission/devpost-entry.md` updated, one block per field                           |
| 3   | Site: update `index.js`, `how-it-works.md`, `limits.md`, `findings.md` to the facts of section 1A, with "on main" marks; keep the quick start on 1.3.2             | Kiro, user merges        | 60 min | a PR; the Pages workflow builds it (a pull request only builds; a push to `main` deploys) |
| 4   | Check the deployed site from a logged-out browser (the checklist item of the Kiroween submission) and the Devpost page after pasting                               | user                     | 20 min | two ticks in `kiroween.md`                                                                |
| 5   | Add one concrete Kiro example to the "How we built it" field (see 4.3)                                                                                             | Kiro writes, user pastes | 20 min | a paragraph                                                                               |
| 6   | `docs/submission/kiro-usage.md` and the Kiroween checklist: add the work since 11-30 (4 steps, 3 rule IDs, the predictions loop)                                   | Kiro                     | 30 min | updated files                                                                             |
| 7   | Slides and video: **do not change** (they are 1.3.2 artifacts); add "see the repository for what came after" only if the user wants                                | user                     | 0      | none                                                                                      |

Total about 3 hours of work, which leaves a day of margin. Items 2, 3, and 5 can run in parallel.

What not to do in the remaining time: new rules, a version bump, a publish, changes to the video, slide redesign, new Patterns. Each adds a new claim to verify and the margin is better spent on the checks above.

## 4. Draft text (for the user to review before anything is applied)

### 4.1 Elevator pitch (200 characters at most)

Today's (about this, from `devpost-entry.md`, 197 characters): "A CDK plugin: you declare which S3 buckets must stay out of reach, and it stops any IAM path to them (Lambda, ECS, EC2, CodeBuild and more) in cdk synth. Lean 4 computes and checks the findings."

The tagline on the page ("A formally verified security tool ... Its findings are verified using Lean 4") is a separate field (the short description). Proposed replacement, which keeps the claim to what is true (both counted with `wc -m` on 2026-12-04; Devpost cuts at 200):

```text
A CDK plugin that stops IAM paths to the S3 buckets you protect, in cdk synth. For the iam:PassRole path Lean 4 computes the findings and a theorem ties them to the rule.
```
(170 characters.) A shorter one: "A CDK plugin that stops IAM paths to protected S3 buckets in cdk synth. Lean 4 computes the findings of the main path and checks that TypeScript agrees." (152 characters.)

### 4.2 Accomplishments (replace the number bullets)

```markdown
- 58 decisions of the real IAM engine, compared with our rule (`SimulateCustomPolicy`).
- Predictions written and committed before each run: 113 realistic CDK stacks on `main` (84 up to the published 1.3.2), the 91 pathfinding.cloud paths, and a 27-variant application. Where a prediction was wrong we corrected the record and left the prediction file alone: RS-70 and RS-98 (a `*` in an ARN pattern may stand for a colon, for roles and for users).
- pathfinding.cloud: 60 of 91 paths reported by the published 1.3.2, 78 of 91 on `main` (a path is counted when its preconditions are reproduced in a two-role model; it is not a working attack). The 13 that stay accepted (`bedrock-007`, `cloudformation-002`, `cloudformation-005`, `codedeploy-001`, `glue-002`, `iam-001`, `iam-007`, `iam-008`, `iam-010`, `iam-011`, `iam-013`, `iam-016`, `sts-001`) are grouped by cause in `docs/COVERAGE.md` (G-B2, G-B3, G-C1, G-C3).
- Our own mistakes, found by these checks: three bugs in published releases (1.2.1, 1.3.1, 1.3.2), and, after submission, four gaps of our own implementation that the predictions exposed before merge (a template with no IAM resource was accepted as empty; a plugin branch skipped models without roles).
- A list of what ProofGate still misses or rejects, one row per gap (`docs/COVERAGE.md`).
```

### 4.3 One concrete Kiro example for "How we built it"

Pick the one the user can stand behind from the log; this one is in `kiroween.md` for 2026-12-03:

```markdown
A concrete case of the spec loop: for the public bucket policy rule we wrote the requirement and the predictions for eight stacks first, then the tests (26 red), then the code. Three of the eight stacks were still accepted after the extractor change. The predictions were right and our plugin skipped every model without an IAM role. The tests for that gap were written red first, then fixed. The log of each session, with the failures, is in `.kiro/steering/kiroween.md`.
```

### 4.4 "After the submission" block (only if choice B-1)

```markdown
**After submission (on `main`, not in the published 1.3.2).** Eight more resource types that run as a role (EC2 instances, launch templates, ECS task definitions, SageMaker notebooks, App Runner, Batch, Bedrock AgentCore), the credentials of IAM users, and a new rule `PG-IAM-006` for the public principals: the guest role of a Cognito identity pool and a bucket policy with `Principal: "*"`. 78 of the 91 pathfinding.cloud paths are reported (60 in 1.3.2). Every change only adds findings or rejections. The list of what is still missed is `docs/COVERAGE.md`; the changes are in `CHANGELOG.md` under "Unreleased".
```

### 4.5 Site changes (one PR)

- `index.js` "Findings": add the fourth row `PG-IAM-006` marked "on main (not in 1.3.2)".
- `index.js` "How it was checked": 113 stacks (84 in 1.3.2), 78 of 91 (60 in 1.3.2), with "on main" in the label; keep the 58, the 2,000, and the 14 of 15 (the 27-variant run is on 1.3.2).
- `index.js` "Limits" and `limits.md`: replace the "Not modeled" sentence with the current one from `README.md`.
- `how-it-works.md` line 42 to 46 and `limits.md` line 22 to 24: same numbers.
- Keep "Version 1.3.2" in the install note and add one line: "`main` is ahead of the published version; see the CHANGELOG."
- Do not touch the quick start (it is tested against 1.3.2 in CI).

## 5. Risks and checks

- The page and the repository must not contradict each other: after the edits, run `grep` for "60 of", "84", "three findings" across `packages/site`, `README*`, and `docs/submission` and read every hit once.
- The Pages deploy is by push to `main`; a pull request only builds. After the merge, open the site and check the two changed numbers.
- Devpost: the user pastes the text; I cannot edit the page. After pasting, reload the page logged out and read the "Accomplishments" field once.
- If the user chooses B-2 (publish 1.4.0), stop and plan the release as its own task: version, CHANGELOG, the end card of the video, the Codespace, the CI npm demo.

## 6. Decisions needed from the user

1. B-1 (keep 1.3.2, add an "After submission" block) or B-2 (publish 1.4.0)? Recommended: B-1.
2. May the short description and the first line be softened as in 4.1? It is the most likely point for a careful judge to challenge ("formally verified" for the whole tool). The user wrote the current short description word for word on 2026-11-30, so this is the user's call.
3. Which Kiro example for 4.3? The proposed one, or another from the log?
4. Should I start on items 3 and 6 now (the site PR and the usage log), while the user decides 1 and 2?
