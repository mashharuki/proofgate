# Video script and recording list (R11, tasks 15.1 and 15.2)

Submission version: **1.3.2** on npm. Every output below was taken on 2026-11-29 from 1.3.2: the public CI run of `main` (run 46253956479, job "Demo with the published npm version") and a run from the four published tarballs in a directory outside the repository. Record again if the version changes.

Status: draft by Kiro. The user records and uploads. The check by one viewer who is not a cloud specialist (R11.4) is **not verified** until the user reports it.

## Full script: slides, then the demo clip (about 2 minutes 55 seconds)

The structure is the user's plan (`slides/narration.md`): ten slide pages of the main flow, then the demo clip. The slides part is about 81 s, the clip about 94 s, the total about 175 s, with 5 s to spare under the limit of 3 minutes. I have not watched the recording: the clip rows come from the notes in `slides/narration.md` (read by OCR every 5 seconds), so check the times against the clip before editing. The text in the third column is the narration, and for the clip it is also the subtitle.

| Time         | Screen                                                                        | Narration (English)                                                                                                                                  | Words | Words per second |
| ------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---------------- |
| 0:00 to 0:04 | Cover: "ProofGate synth で止める、権限昇格の道"                               | ProofGate stops privilege escalation paths at synth time.                                                                                            | 8     | 2.0              |
| 0:04 to 0:13 | Page 2: ordinary permissions, one by one, then joined (key, function, bucket) | Each permission looks normal alone. But together, a developer can reach a protected bucket through Lambda.                                           | 16    | 1.8              |
| 0:13 to 0:21 | Page 3: existing tools report per policy; ProofGate shows the path            | The checks we ran reported policy-level findings. ProofGate showed the path to the protected bucket.                                                 | 15    | 1.9              |
| 0:21 to 0:33 | Page 4: four conditions make a path                                           | A path needs four things: pass a role, launch a service, trust from the role, and access to the bucket. All four mean PG-IAM-004.                    | 24    | 2.0              |
| 0:33 to 0:43 | Page 5: two implementations must agree                                        | TypeScript and Lean 4 judge the same model separately. For role-passing paths, Lean computes the findings itself. If they disagree, ProofGate stops. | 22    | 2.2              |
| 0:43 to 0:51 | Page 6: what is not understood is not passed                                  | ProofGate also stops what it does not understand. Unsupported syntax or a disagreement gives PG-IAM-003.                                             | 15    | 1.9              |
| 0:51 to 0:59 | Page 7: four ways of checking (58, 2,000, 84, 60/91; 532 to 0)                | We checked it four ways: real IAM observations, generated tests, realistic stacks, and 91 public paths.                                              | 16    | 2.0              |
| 0:59 to 1:10 | Page 8: 91 public paths, bars 46/47, 6/22, 6/14, 2/8, total 60/91             | We tried 91 public paths. ProofGate found 60, including 46 of 47 role-passing paths. We test preconditions only. The other 31 are not handled yet.   | 25    | 2.3              |
| 1:10 to 1:18 | Page 9: closing: not covered yet, next                                        | Not covered yet: S C P s, permissions boundaries, and role chains. Role chains and data perimeters come next.                                        | 19    | 2.4 (over)       |
| 1:18 to 1:21 | Page 10: divider "止まったら、どう直す？"                                     | Once blocked, how do you fix it?                                                                                                                     | 7     | 2.3 (over)       |
| 1:21 to 1:26 | Clip: heading "Would you approve this CDK change?"                            | Would you approve this CDK change?                                                                                                                   | 6     | 1.2              |
| 1:26 to 1:31 | Clip: public CI, the same stack, customer data                                | Would you approve it for a stack that handles customer data?                                                                                         | 11    | 2.2              |
| 1:31 to 1:36 | Clip: gated synth fails (scene 1, record again) **[record again]**            | ProofGate finds an IAM path to the protected bucket.                                                                                                 | 9     | 1.8              |
| 1:36 to 1:41 | Clip: `PG-IAM-004`, exit 1 **[record again]**                                 | PG-IAM-004 stops synthesis before the change can ship.                                                                                               | 8     | 1.6              |
| 1:41 to 1:46 | Clip: fixed stack, exit 0 **[record again]**                                  | With ProofGate still enabled, synthesis succeeds.                                                                                                    | 6     | 1.2              |
| 1:46 to 1:56 | Clip: overview picture                                                        | ProofGate is an AWS CDK validation plugin for platform and security engineers.                                                                       | 12    | 1.2              |
| 1:56 to 2:01 | Clip: overview picture (subtitle replaced)                                    | For role-passing paths, Lean computes the findings from the model.                                                                                   | 10    | 2.0              |
| 2:01 to 2:06 | Clip: code screen, no subtitle                                                | (none)                                                                                                                                               | 0     | 0.0              |
| 2:06 to 2:11 | Clip: new CDK app in Kiro IDE, policy variable                                | This policy uses a variable that ProofGate cannot evaluate.                                                                                          | 9     | 1.8              |
| 2:11 to 2:16 | Clip: `PG-IAM-003`                                                            | PG-IAM-003 blocks synthesis when that input is unsupported.                                                                                          | 8     | 1.6              |
| 2:16 to 2:21 | Clip: Resource restricted to one folder                                       | In a local rerun, we restrict the policy to one demo folder.                                                                                         | 12    | 2.4 (over)       |
| 2:21 to 2:26 | Clip: exit 0                                                                  | With ProofGate enabled, synthesis exits with code zero.                                                                                              | 8     | 1.6              |
| 2:26 to 2:31 | Clip: Kiro IDE, AWS Documentation MCP                                         | In Kiro IDE, we used the AWS Documentation MCP to study the rules.                                                                                   | 13    | 2.6 (over)       |
| 2:31 to 2:36 | Clip: spec for the missed case (subtitle shortened)                           | Then we specified a missed case: access to part of a bucket.                                                                                         | 12    | 2.4 (over)       |
| 2:36 to 2:41 | Clip: generated tests, 532 failures                                           | The generated test suite started with 532 missed-path failures.                                                                                      | 9     | 1.8              |
| 2:41 to 2:46 | Clip: after the `?` fix, 178                                                  | After fixing the question-mark wildcard, 178 failures remained.                                                                                      | 8     | 1.6              |
| 2:46 to 2:51 | Clip: after the S3 fix, 0 (subtitle shortened)                                | Fixing the bucket-prefix count brought that to zero.                                                                                                 | 8     | 1.6              |
| 2:51 to 2:55 | Clip: last frame (subtitle replaced): link and version                        | ProofGate 1.3.2 is on npm and GitHub.                                                                                                                | 7     | 1.9              |

- Speed: the limit used in `slides/narration.md` is 2.3 words per second. Rows marked "(over)" are above it by at most 0.3 (the closing row, the divider, and three clip rows). Fix by a synthetic voice about 10% faster, or by cutting words in the clip subtitles. The average over the whole video is 1.85 words per second.
- Changed from `slides/narration.md` in this version: page 4 (24 words instead of 32, which was 2.7 words per second), page 7 (new), and four clip rows (shorter or replaced, marked in the Screen column). Nothing else.
- The words on screen that the narration does not read: the "532 → 0" line on page 7 (the clip says it at 2:31 to 2:51), and the credit line "イラスト：いらすとや".
- The hook of R11.1 ("Would you approve it for a stack that handles customer data?") is at 1:21, after the slides. If you want it first, a cold open is possible without new material: put the clip rows 1:21 to 1:46 before the cover, then continue with the cover. The cost is that page 10 ("Once blocked, how do you fix it?") then follows a fix already shown. I have not done this; it is your decision.

### Questions for the user

1. Are the clip subtitles burned into the video, or a separate track? Four rows shorten or replace a subtitle; that needs a track you can edit, or a re-edit.
2. Is the voice synthetic (as `slides/narration.md` assumes) or your own? The speed limit above is for a synthetic voice.
3. (Answered.) The Documentation MCP line at 2:26 is supported: `.kiro/steering/kiroween.md` records its use on 2026-11-18 and 2026-11-19.

## What is out of date in the demo clip

| Clip time  | Scene                                                                                                | Out of date?                                                                                                                                                      | Action                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 0 to 25 s  | Public CI: plain synth 0, gated synth `PG-IAM-004`, fixed stack 0                                    | **Yes.** The old CI ran 1.2.0. In 1.3.x the output has the `Lean certificate` line and the report version, and the gated synth takes longer (see "Waiting time"). | **Record again** (scene 1 below).                                                                                                        |
| 25 to 40 s | Overview of the plugin; "It checks a model ... with Lean and reports findings"                       | Wording only. For the `iam:PassRole` shape Lean now computes the findings, and the result is compared with TypeScript.                                            | Replace the subtitle (below). Re-edit, no new recording.                                                                                 |
| 40 to 65 s | New CDK app in Kiro IDE: a policy variable gives `PG-IAM-003`; restricting the Resource gives exit 0 | Probably not. The verdicts are the same, and the unsupported-syntax text for a policy variable was not changed in 1.3.2.                                          | Check on the recording day that the text on screen matches the output of 1.3.2 (run the same app once). Record again only if it differs. |
| 65 to 90 s | Kiro process: 532, then 178, then 0 failures                                                         | No. These are facts of the work in Kiro (`83a357a`, `0bdee5e`, `e11b4b2`).                                                                                        | Keep.                                                                                                                                    |
| 90 to 94 s | Last subtitle                                                                                        | Yes: it repeats slide 6.                                                                                                                                          | Replace with the link and the version (below).                                                                                           |

## Scene 1: the public CI (record again)

Where: the Actions page of the repository, the latest run on `main`, job "Demo with the published npm version", or a clean terminal that runs the same steps (second command block). The public CI is better for the video: it is what a judge can open.

Run (verified): https://github.com/mashharuki/proofgate/actions/runs/46253956479

Lines to show and highlight (from the log of that job):

```text
step 1/4 plain synth: exit 0 (as expected)
step 2/4 gated synth: exit 1, PG-IAM-004 (as expected)
    ProofGate version in the CDK report: 1.3.2
    ProofGate is on: protected bucket arn:aws:s3:::proofgate-protected-data
    ProofGate: Lean certificate for VulnerableAppStack.template.json checked by the Lean kernel (decide +kernel)
    ERROR DeveloperRole58EC5A58 can pass role ProtectedDataRoleCDFF69BA to lambda.amazonaws.com and launch it (lambda:CreateFunction); ProtectedDataRoleCDFF69BA trusts lambda.amazonaws.com and can access protected bucket
step 3/4 fix: removed the iam:PassRole statement (examples/vulnerable-app/fix.patch)
step 4/4 gated synth of the fixed stack: exit 0 (as expected)
```

Highlight, in this order: `exit 0` (plain), `PG-IAM-004` and `exit 1`, the principal `DeveloperRole58EC5A58`, the role `ProtectedDataRoleCDFF69BA`, `can access protected bucket`, `Lean certificate ... (decide +kernel)`, then the `-` lines of the diff, then `exit 0` of step 4.

Diff to show (step 3): the removal of the `iam:PassRole` statement (8 lines, `examples/vulnerable-app/fix.patch`).

Subtitles for this scene (keep the existing ones, 0 to 25 s): "Would you approve this CDK change?", "Would you approve it for a stack that handles customer data?", "ProofGate finds an IAM path to the protected bucket.", "PG-IAM-004 stops synthesis before the change can ship.", "With ProofGate still enabled, synthesis succeeds." One added line, if time allows (7 words): "Lean checks the result before the stack is accepted."

Evidence to name: `scripts/demo-fix.mjs`, `docs/GETTING_STARTED.md`, the CI job.

## Replacement subtitles

| Clip time  | Old                                                                                            | New                                                                              | Words |
| ---------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----- |
| 35 to 40 s | It checks a model of the synthesized template with Lean and reports findings during synthesis. | For role-passing paths, Lean computes the findings from a model of the template. | 13    |
| 90 to 94 s | Lean checks the finite model built from the synthesized CDK template.                          | ProofGate 1.3.2 is on npm. github.com/mashharuki/proofgate                       | 7     |

The new 35 to 40 s line says "from a model of the template" on purpose: the model comes from TypeScript, and the video must not say that Lean proves the stack safe on its own (R9.3, `docs/ASSUMPTIONS.md`). Do not use "prove", "proof", or "independently" in a subtitle.

## Waiting time

Measured on 2026-11-29 with the published 1.3.2 packages, in a directory outside the repository, on the author's MacBook (10 cores) with a load average of 2 to 6 (the editors were open, nothing else heavy), 6 runs each, `cdk synth --quiet`:

| Stack                                                  | Plain synth  | Gated synth (`PROOFGATE=1`)                                   | Exit |
| ------------------------------------------------------ | ------------ | ------------------------------------------------------------- | ---- |
| `vulnerable-app` (rejected, `PG-IAM-004`)              | 1.5 to 1.9 s | 5.0 to 5.2 s (one run 7.3 s, the first after the build)       | 1    |
| `vulnerable-app` after the fix                         | 1.4 to 1.8 s | 2.0 to 2.6 s                                                  | 0    |
| `scale-stacks` baseline, 3 stacks, as written (3 runs) | 2.8 s        | 21.6 to 25.9 s; three kernel certificates, no `native_decide` | 0    |

The same app took 76 s, with one certificate falling back to `native_decide`, when other processes loaded the machine (load average 10 to 30). The time limit of the kernel check (60 s) is wall-clock time, so a loaded machine can hit it; the result is the same verdict with a different method line. The values of 1.2.0 (2.3 s for the gated rejected stack) come from the earlier measurement and were not repeated.

In the video, the gated command of the rejected stack is a pause of about 5 s after the command. Options, in my order of preference:

1. Keep the pause and add the subtitle "Lean checks the model during synthesis." It shows the cost and what pays for it.
2. Cut the pause in editing. Allowed, because the video is not a timing claim; do not write a time on screen if you cut.

## Terminal recording, if you record the commands yourself (task 15.2)

Use a clean directory outside the repository, so that the output is the published one:

```bash
node scripts/prepare-npm-demo.mjs /tmp/proofgate-npm-demo 1.3.2
cd /tmp/proofgate-npm-demo && npm install && npx tsc -p tsconfig.json
node <repo>/scripts/demo-fix.mjs --app-dir /tmp/proofgate-npm-demo
```

- Terminal: dark background, font size 18 pt or larger, about 100 columns, so that the `ERROR` line fits without wrapping (it is about 230 characters; it wraps, so highlight it in editing instead of relying on one line).
- Clear the screen before each step. Do not show the shell prompt with a user name or a path under your home directory.
- Show no token or credential. The demo uses no AWS account.
- The CDK prints warnings about `@aws-cdk/...` feature flags in some runs; they are not from ProofGate. Crop them or say nothing.

## Trust boundary on screen (R11.3, R9)

Slide 6 and the appendix slide carry it. If one sentence is needed in the narration: "Lean checks a model that TypeScript builds from the synthesized template; the extractor, the tables, and the assumption that the template is what is deployed are trusted." This is the wording of `docs/ASSUMPTIONS.md`.

## Evidence per scene (R11.2)

| Scene                         | Evidence to link or show                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Public CI                     | the Actions run above; `scripts/demo-fix.mjs`; `examples/vulnerable-app/fix.patch`                                                          |
| Policy variable, `PG-IAM-003` | `docs/SUPPORTED_IAM.md` (policy variables are not evaluated)                                                                                |
| Kiro process                  | `.kiro/specs/proofgate-verification-hardening/summary.md`; commits `af9fcdf`, `83a357a`, `0bdee5e`, `e11b4b2`; `.kiro/steering/kiroween.md` |
| Last line                     | the repository and `@proofgate-cdk/cdk-plugin` 1.3.2                                                                                        |

## Not claimed in the video

- That Lean proves IAM, CloudFormation, or the extractor.
- That "60/91" are working attacks (slide 7 says the attack preconditions are reproduced).
- Anything from the external review or the earlier MVP (earlier decision of the user).
- Work done before the Kiro handover as Kiro work (`.kiro/steering/kiroween.md`).

## Checks before upload

- [ ] The version on screen is 1.3.2 everywhere (CI log, last line, Devpost text).
- [ ] The video is public and opens from a logged-out browser (task 18).
- [ ] The length is under 3 minutes.
- [ ] The one-viewer check (R11.4): not verified until reported.
