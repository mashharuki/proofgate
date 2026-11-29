# Video script and recording list (R11, tasks 15.1 and 15.2)

Submission version: **1.3.2** on npm. Every output below was taken on 2026-11-29 from 1.3.2: the public CI run of `main` (run 46253956479, job "Demo with the published npm version") and a run from the four published tarballs in a directory outside the repository. Record again if the version changes.

Status: draft by Kiro. The user records and uploads. The check by one viewer who is not a cloud specialist (R11.4) is **not verified** until the user reports it.

## Full script: cold open, slides, then the demo clip (about 2:54, 339 words)

Decisions of the user (2026-11-29): the clip subtitles are **burned in**, the voice is **synthesized later**, and the hook goes **first**. The order is therefore: a cold open of the re-recorded scene 1 (the question and the stop, about 16 s), the cover, the slide pages 2 to 10, then the rest of the clip, then an end card. The total is about 174 s, with about 6 s to spare under the limit of 3 minutes. I have not watched the recording: the clip rows come from the notes in `slides/narration.md` (read by OCR every 5 seconds), so check the times against the clip before editing. The third column is the narration. For burned-in rows it is also the text on screen, and it must stay as it is.

| Time         | Screen                                                             | Narration (English)                                                                                                                                  | Words | Words per second |
| ------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---------------- |
| 0:00 to 0:03 | Cold open (public CI, re-recorded): the question                   | Would you approve this CDK change?                                                                                                                   | 6     | 2.0              |
| 0:03 to 0:08 | Cold open: plain synth passes; the stack handles customer data     | Would you approve it for a stack that handles customer data?                                                                                         | 11    | 2.1              |
| 0:08 to 0:13 | Cold open: gated synth fails, the path is highlighted              | ProofGate finds an IAM path to the protected bucket.                                                                                                 | 9     | 2.0              |
| 0:13 to 0:16 | Cold open: `PG-IAM-004`, exit 1                                    | PG-IAM-004 stops synthesis before the change can ship.                                                                                               | 8     | 2.2              |
| 0:16 to 0:20 | Cover                                                              | ProofGate stops privilege escalation paths at synth time.                                                                                            | 8     | 2.0              |
| 0:20 to 0:29 | Page 2: ordinary permissions, one by one, then joined              | Each permission looks normal alone. But together, a developer can reach a protected bucket through Lambda.                                           | 16    | 1.8              |
| 0:29 to 0:37 | Page 3: existing tools report per policy; ProofGate shows the path | The checks we ran reported policy-level findings. ProofGate showed the path to the protected bucket.                                                 | 15    | 1.9              |
| 0:37 to 0:49 | Page 4: four conditions make a path                                | A path needs four things: pass a role, launch a service, trust from the role, and access to the bucket. All four mean PG-IAM-004.                    | 24    | 2.0              |
| 0:49 to 0:59 | Page 5: two implementations must agree                             | TypeScript and Lean 4 judge the same model separately. For role-passing paths, Lean computes the findings itself. If they disagree, ProofGate stops. | 22    | 2.2              |
| 0:59 to 1:07 | Page 6: what is not understood is not passed                       | ProofGate also stops what it does not understand. Unsupported syntax or a disagreement gives PG-IAM-003.                                             | 15    | 1.9              |
| 1:07 to 1:15 | Page 7: four ways of checking                                      | We checked it four ways: real IAM observations, generated tests, realistic stacks, and 91 public paths.                                              | 16    | 2.0              |
| 1:15 to 1:26 | Page 8: 91 public paths, total 60/91                               | We tried 91 public paths. ProofGate found 60, including 46 of 47 role-passing paths. We test preconditions only. The other 31 are not handled yet.   | 25    | 2.3              |
| 1:26 to 1:34 | Page 9: closing: not covered yet, next                             | Not covered yet: S C P s, permissions boundaries, and role chains. Role chains and data perimeters come next.                                        | 19    | 2.4 (TTS +15%)   |
| 1:34 to 1:37 | Page 10: divider                                                   | Once blocked, how do you fix it?                                                                                                                     | 7     | 2.3 (TTS +15%)   |
| 1:37 to 1:42 | Clip (re-recorded): the fix diff, then the gated synth passes      | With ProofGate still enabled, synthesis succeeds.                                                                                                    | 6     | 1.2              |
| 1:42 to 1:52 | Clip, burned-in subtitle (clip 25 to 35 s)                         | ProofGate is an AWS CDK validation plugin for platform and security engineers.                                                                       | 12    | 1.2              |
| 1:52 to 1:58 | Clip, burned-in (35 to 40 s); freeze the last frame 0.8 s          | It checks a model of the synthesized template with Lean and reports findings during synthesis.                                                       | 15    | 2.6 (TTS +15%)   |
| 1:58 to 2:03 | Clip (40 to 45 s): code screen, no subtitle                        | (none)                                                                                                                                               | 0     | 0.0              |
| 2:03 to 2:08 | Clip, burned-in (45 to 50 s): new CDK app in Kiro IDE              | This policy uses a variable that ProofGate cannot evaluate.                                                                                          | 9     | 1.8              |
| 2:08 to 2:13 | Clip, burned-in (50 to 55 s): `PG-IAM-003`                         | PG-IAM-003 blocks synthesis when that input is unsupported.                                                                                          | 8     | 1.6              |
| 2:13 to 2:18 | Clip, burned-in (55 to 60 s)                                       | In a local rerun, we restrict the policy to one demo folder.                                                                                         | 12    | 2.4 (TTS +15%)   |
| 2:18 to 2:23 | Clip, burned-in (60 to 65 s): exit 0                               | With ProofGate enabled, synthesis exits with code zero.                                                                                              | 8     | 1.6              |
| 2:23 to 2:28 | Clip, burned-in (65 to 70 s): Kiro IDE                             | In Kiro IDE, we used the AWS Documentation MCP to study the rules.                                                                                   | 13    | 2.6 (TTS +15%)   |
| 2:28 to 2:35 | Clip, burned-in (70 to 75 s); freeze 2.0 s                         | Then we wrote a spec for a case we had missed: access to part of a bucket.                                                                           | 17    | 2.4 (TTS +15%)   |
| 2:35 to 2:40 | Clip, burned-in (75 to 80 s): 532                                  | The generated test suite started with 532 missed-path failures.                                                                                      | 9     | 1.8              |
| 2:40 to 2:45 | Clip, burned-in (80 to 85 s): 178                                  | After fixing the question-mark wildcard, 178 failures remained.                                                                                      | 8     | 1.6              |
| 2:45 to 2:50 | Clip, burned-in (85 to 90 s): 0; freeze 0.4 s                      | Fixing how we counted access to part of a bucket brought that to zero.                                                                               | 14    | 2.6 (TTS +15%)   |
| 2:50 to 2:54 | End card: 1.3.2, npm and GitHub (the clip is cut at 90 s)          | ProofGate 1.3.2 is on npm and GitHub.                                                                                                                | 7     | 1.8              |

- Speed: the limit in `slides/narration.md` is 2.3 words per second for a synthetic voice. Rows marked "(TTS +15%)" are between 2.3 and 2.6: set the voice about 15% faster for them (most synthesis tools have a speed setting), or leave them. The burned-in rows were the problem: the old plan read them at up to 3.2 words per second. Four of them are now held for 0.4 to 2.0 s by freezing the last frame (about 4 s in total), which is a basic edit in any video tool. The average of the whole video is 1.94 words per second.
- Changed from `slides/narration.md`: the order (hook first), page 4 (24 words instead of 32, which was 2.7 words per second), page 7 (new), the frozen frames, the cut of the last clip subtitle at 90 s ("Lean checks the finite model built from the synthesized CDK template."; it repeats page 5) and the end card in its place. The burned-in subtitles themselves are not changed.
- The cold open is re-recorded on 1.3.2 (scene 1 below), so its subtitles are new and its times are ours. The divider at 1:34 ("Once blocked, how do you fix it?") still works: the cold open stops at the block, and the clip then starts with the fix.
- The "532 → 0" line on page 7 is not read; the clip says it at 2:34 to 2:50. The credit line "イラスト：いらすとや" is not read.
- The burned-in line at 1:52 ("It checks a model of the synthesized template with Lean and reports findings during synthesis.") is less precise than page 5: for the `iam:PassRole` shape Lean computes the findings from the model, and the result is compared with TypeScript. It is not wrong, and it says nothing about proof, so it stays. Do not read "prove", "proof", or "independently" anywhere.
- With the cold open first, the cover is a 4 s title card after the hook. If you need more time, the cover and the page 3 narration (8 s) are the cheapest to cut.

## What is out of date in the demo clip

| Clip time  | Scene                                                                                                | Out of date?                                                                                                                                                      | Action                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 0 to 25 s  | Public CI: plain synth 0, gated synth `PG-IAM-004`, fixed stack 0                                    | **Yes.** The old CI ran 1.2.0. In 1.3.x the output has the `Lean certificate` line and the report version, and the gated synth takes longer (see "Waiting time"). | **Record again** (scene 1 below).                                                                                                        |
| 25 to 40 s | Overview of the plugin; "It checks a model ... with Lean and reports findings"                       | Wording only. For the `iam:PassRole` shape Lean now computes the findings, and the result is compared with TypeScript.                                            | Keep: the subtitle is burned in. The wording is less precise than page 5 (see the notes under the full script).                          |
| 40 to 65 s | New CDK app in Kiro IDE: a policy variable gives `PG-IAM-003`; restricting the Resource gives exit 0 | Probably not. The verdicts are the same, and the unsupported-syntax text for a policy variable was not changed in 1.3.2.                                          | Check on the recording day that the text on screen matches the output of 1.3.2 (run the same app once). Record again only if it differs. |
| 65 to 90 s | Kiro process: 532, then 178, then 0 failures                                                         | No. These are facts of the work in Kiro (`83a357a`, `0bdee5e`, `e11b4b2`).                                                                                        | Keep.                                                                                                                                    |
| 90 to 94 s | Last subtitle                                                                                        | Yes: it repeats slide 6.                                                                                                                                          | Cut the clip at 90 s; the end card carries the link and the version.                                                                     |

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

Subtitles for this scene: new, made for the new recording (the old ones are burned into the old clip, which is not used for this scene). The cold open uses the first four lines of the table above; the clip then restarts with the fix and "With ProofGate still enabled, synthesis succeeds." (the second half of the scene: step 3 diff, step 4 exit 0). Keep each subtitle on screen for at least the time in the table, so that the voice fits.

Evidence to name: `scripts/demo-fix.mjs`, `docs/GETTING_STARTED.md`, the CI job.

## Subtitles that stay, and the end card

The burned-in subtitles of the clip (25 to 90 s) are not changed. The voice reads them as they are; the speed problem is solved by freezing the last frame (table above), not by changing the text. Not read, and not to be added to the voice: "prove", "proof", "independently".

End card (4 s, made in the video tool, dark background like the slides): "ProofGate 1.3.2" large, `@proofgate-cdk/cdk-plugin` and `github.com/mashharuki/proofgate` below, the narration "ProofGate 1.3.2 is on npm and GitHub." The link is spelled out on screen, not read.

## Waiting time

Measured on 2026-11-29 with the published 1.3.2 packages, in a directory outside the repository, on the author's MacBook (10 cores) with a load average of 2 to 6 (the editors were open, nothing else heavy), 6 runs each, `cdk synth --quiet`:

| Stack                                                  | Plain synth  | Gated synth (`PROOFGATE=1`)                                   | Exit |
| ------------------------------------------------------ | ------------ | ------------------------------------------------------------- | ---- |
| `vulnerable-app` (rejected, `PG-IAM-004`)              | 1.5 to 1.9 s | 5.0 to 5.2 s (one run 7.3 s, the first after the build)       | 1    |
| `vulnerable-app` after the fix                         | 1.4 to 1.8 s | 2.0 to 2.6 s                                                  | 0    |
| `scale-stacks` baseline, 3 stacks, as written (3 runs) | 2.8 s        | 21.6 to 25.9 s; three kernel certificates, no `native_decide` | 0    |

The same app took 76 s, with one certificate falling back to `native_decide`, when other processes loaded the machine (load average 10 to 30). The time limit of the kernel check (60 s) is wall-clock time, so a loaded machine can hit it; the result is the same verdict with a different method line. The values of 1.2.0 (2.3 s for the gated rejected stack) come from the earlier measurement and were not repeated.

In the video, the gated command of the rejected stack is a pause of about 5 s after the command. Options, in my order of preference:

1. Keep the pause and add the subtitle "Lean checks the model during synthesis." (possible only in the cold open and the end of scene 1, where the subtitles are new; the burned-in subtitles of the clip cannot take it). It shows the cost and what pays for it.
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
