# Trial protocol: can a CDK user fix the stack alone?

Japanese version, for participants who read Japanese: [trial-protocol.ja.md](trial-protocol.ja.md) (it points to `docs/GETTING_STARTED.md`).

Spec `proofgate-kiroween-submission`, R6. The user (the author of ProofGate) runs the trials. Kiro wrote this protocol and the sheet, and records only results that the user sends.

## Participants

- Two people who have written or reviewed AWS CDK code before. They have not worked on ProofGate and have not seen a ProofGate demo.
- Each participant uses their own machine, or a GitHub Codespace once that entry exists.

The message to send, the timetable of a session, and the consent questions are in [trial-invitation.md](trial-invitation.md).

## What the participant gets

1. A link to `docs/GETTING_STARTED.en.md` in the repository.
2. This task, read out or sent as text, word for word:

   > This repository has a CDK app that ProofGate rejects. Using only `docs/GETTING_STARTED.en.md`, find out why the app is rejected. Then change the CDK code so that ProofGate accepts the app **without an exception**, and tell us when you are done. Please think aloud while you work.

3. The sheet (`trial-sheet.md`) for the observer.

Nothing else: no slides, no explanation of IAM or of Lean, no hint about which lines to change.

## What the observer may say

- Before the start: the task text above, and "I can't answer questions about ProofGate during the task; please use the guide."
- During the task: only "Please use the guide" when asked about ProofGate, CDK, or the fix. Questions and requests for help are written on the sheet, word for word.
- The observer may help with problems of the machine that the guide does not cover (no network, a full disk). Such help is written on the sheet.
- The participant may stop at any time. The time and the reason are written down.

## Part 2

After Part 1, in the same session, the participant writes a stack instead of fixing one (`trial-part2.md`: the task, the starter file, what the observer records, and the reference solutions for the observer). Part 2 uses section 9 of the guide.

## Times, measured separately

- **Setup time:** from opening the guide to the end of `pnpm lean:build` (guide section 2). If the participant's machine already has the tools, the time of the missing parts is measured, and the sheet says which were already there.
- **Task time (Part 1):** from the start of guide section 4 to the participant saying "done" or stopping.
- **Task time (Part 2):** from the moment the task of `trial-part2.md` is read out to "done" or stopping; the observer stops it after 30 minutes.

## What is recorded

See `trial-sheet.md`. In short:

- where the participant looked first in the rejection output;
- whether they could say, from the terminal alone, who can reach the data, which data, and what to change;
- what they changed, as a diff, and whether the gate then accepted the stack;
- whether they used an acknowledgement or an allow list instead of a fix;
- text they misread or asked about;
- their own words at the end: who would use this, what it stopped, how they fixed it;
- for Part 2: the first version they wrote, what ProofGate said, what they changed, and the answer to "In your final stack, does `PublicApiFunction` have any way to read `CustomerData`?" (see `trial-part2.md`).

## Version

Write the commit (`git log --oneline -1`) or the npm version that the participant used on the sheet. The planned version is 1.3.1 (or the release after it, if any); a trial before the release uses `main`.

## After the trial

- The user sends the filled sheet (text or a photo) to Kiro.
- Kiro copies it into `trial-results.md` without rewording (a sheet in another language is kept as written, with an English translation marked as a translation), and maps each confusion to the output candidates C1 to C4 (`.kiro/specs/proofgate-kiroween-submission/output-checklist.md`) or to a new one.
- Results are cited in the submission only as recorded, with the number of participants. Until the sheets arrive, `trial-results.md` says "not verified".
- Participants are named only with their consent; otherwise as "participant 1" and "participant 2".
