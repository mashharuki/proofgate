# Trial sheet

Japanese version: [trial-sheet.ja.md](trial-sheet.ja.md). A sheet written in Japanese is kept as written, and Kiro adds an English translation marked as a translation.

Fill one sheet per participant. Write what the participant said and did, in their words where possible. Do not interpret.

| Field                                                               | Value                                                    |
| ------------------------------------------------------------------- | -------------------------------------------------------- |
| Participant                                                         | participant 1 / participant 2 (a name only with consent) |
| Date and place                                                      |                                                          |
| CDK experience (years, roles)                                       |                                                          |
| Machine (OS, chip) or Codespace                                     |                                                          |
| Version used (`git log --oneline -1` or the npm version)            |                                                          |
| Tools already installed before the trial (Node.js, pnpm, elan, git) |                                                          |

## Setup (guide section 2)

| Field                                                 | Value |
| ----------------------------------------------------- | ----- |
| Start time                                            |       |
| End time (end of `pnpm lean:build`)                   |       |
| Steps that failed or needed help, with the error text |       |

## Task (guide sections 3 and 4)

| Field                              | Value |
| ---------------------------------- | ----- |
| Start time                         |       |
| End time (said "done", or stopped) |       |
| Stopped before the end? Why?       |       |

1. After step 2 (the rejection), where did they look first? (the `ERROR` line, `Suggested fix`, `Acknowledge with`, the JSON report, the source, other)

2. Without help, could they say:

   | Question                      | Yes / partly / no | Their words |
   | ----------------------------- | ----------------- | ----------- |
   | Who can reach the data?       |                   |             |
   | Which data, and through what? |                   |             |
   | What should be changed?       |                   |             |

3. What did they change? (paste the diff, or describe it)

4. Did ProofGate accept the stack after the change? (exit code of step 4)

5. Did they try an acknowledgement (`Validations.of(app).acknowledge`), `allowedPassRoleTargets`, or deleting the plugin, instead of a fix? Which, and why?

6. Text they misread, asked about, or called confusing (quote it):

7. Questions they asked the observer (word for word), and any help given:

## At the end of Part 1 (ask these three questions, write the answers word for word)

1. "Who would use this?"
2. "What did it stop?"
3. "How did you fix it?"

Anything else they said:

## Part 2: write the stack (`trial-part2.md`)

| Field                                            | Value |
| ------------------------------------------------ | ----- |
| Start time                                       |       |
| End time (said "done", or stopped at 30 minutes) |       |
| Stopped before the end? Why?                     |       |
1. First version of `ReportFunction`, `PublicApiFunction`, and `Deploy` (paste, or describe). Did `Deploy` get `iam:PassRole` on `*`, or a wide `lambda:*`? Their reason:
2. What ProofGate said about the first version (exit code, rule IDs, the line they read first):
3. Where did they look, and what did they change after the rejection? (one row per round)
   | Round | What they read / said | What they changed | Exit code of the next run |
   | ----- | --------------------- | ----------------- | ------------------------- |
4. Did they use an acknowledgement, `allowedPassRoleTargets`, or `AdministratorAccess`? Which, and their reason (word for word). If they thought a team would need an exception, what did they say?
5. Final code (diff against `part2.ts`):
6. Did ProofGate accept the final stack? Exit code:
7. Text they misread, asked about, or called confusing (quote it):
8. Questions asked to the observer (word for word), and any help given:
9. Ask: "In your final stack, does `PublicApiFunction` have any way to read `CustomerData`?" Their answer, word for word (do not comment):
10. Which reference solution (`trial-part2.md`) is closest to the final stack, if any:
