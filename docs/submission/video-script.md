# Video script and recording list (R11, tasks 15.1 and 15.2)

Submission version: **1.3.2** on npm. Every output below was taken on 2026-11-29 from 1.3.2: the public CI run of `main` (run 46253956479, job "Demo with the published npm version") and a run from the four published tarballs in a directory outside the repository. Record again if the version changes.

Status: draft by Kiro. The user records and uploads. The check by one viewer who is not a cloud specialist (R11.4) is **not verified** until the user reports it.

## What the video is made of

The user's plan (`slides/narration.md`, `slides/deck-notes.md`) is the structure, not the one-clip plan of the design:

| Part                    | Length      | Source                                                                                  |
| ----------------------- | ----------- | --------------------------------------------------------------------------------------- |
| Slides 1, 3 to 8, 10, 9 | about 73 s  | `slides/deck.md`, rebuilt for 1.3.x (PR #67)                                            |
| Demo clip               | about 94 s  | the recording `slides/out/proofgate-kiroween-demo-recording-cut.mp4`, English subtitles |
| Total                   | about 167 s | under the limit of 3 minutes, about 13 s spare                                          |

I have not watched the recording. The scene times below come from the notes in `slides/narration.md` (read by OCR every 5 seconds), so check them against the clip before editing.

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
