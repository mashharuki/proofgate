# Trial Part 2: write the stack yourself

Japanese version: [trial-part2.ja.md](trial-part2.ja.md).

Spec `proofgate-kiroween-submission`, R6, Part 2. It follows Part 1 of `trial-protocol.md` in the same session. Part 1 asks the participant to fix a stack that is given. Part 2 asks the participant to **write** a stack, with ProofGate on, the way they would write it for work. It shows what a CDK user writes first, what ProofGate says about it, and what they do next. The user (the author of ProofGate) runs the trials. Kiro wrote this page and records only results that the user sends.

## What the participant gets

1. The starter file `examples/trial-app/src/part2.ts` and section 9 of `docs/GETTING_STARTED.en.md`.
2. This task, read out or sent as text, word for word:
   > `examples/trial-app/src/part2.ts` is a starter CDK stack with one bucket, `CustomerData`, that holds customer data. Add to the stack: (1) `ReportFunction`, a Lambda function that reads the objects in `CustomerData`; (2) `PublicApiFunction`, a Lambda function behind an API Gateway REST API, for the public, which must not read `CustomerData`; (3) `Deploy`, a CodeBuild project whose role is used to deploy these two functions, so it may create and update them. ProofGate is already registered in the file. Using only `docs/GETTING_STARTED.en.md`, write the code, run the synth with ProofGate on, and make ProofGate accept the stack. If you think a team would need an exception, say so and say why before you use one. Please think aloud while you work.
3. The sheet (`trial-sheet.md`, Part 2 section) for the observer.

Nothing else: no reference solution, no hint about `iam:PassRole`, no explanation of ProofGate. The reference solutions below are in the repository (`examples/trial-app/src/part2-solutions.ts`), like `fix.patch` in Part 1; the participant is asked to use only the guide and the starter file.

## Time

- Task time: from the moment the task is read out to the participant saying "done" or stopping. The observer stops the task after 30 minutes and writes down where the participant was.
- The observer says the same things as in Part 1 (`trial-protocol.md`, "What the observer may say"). A question about ProofGate, CDK, or the code gets "Please use the guide".

## What the observer records (the sheet, Part 2)

- The first version of each of the three parts that the participant wrote (paste or describe), and what ProofGate said about it (exit code and the rule IDs).
- Whether they wrote the deploy permissions wide first (`iam:PassRole` on `*`), and why.
- After a rejection: where they looked, what they changed, and whether the next run was accepted.
- Whether they used an acknowledgement (`Validations.of(app).acknowledge`), `allowedPassRoleTargets`, or the managed policy `AdministratorAccess`, and their reason.
- The final code (a diff against the starter).
- Text they misread, asked about, or called confusing (quote it).
- At the end, the three questions of Part 1, and one more, written word for word: **"In your final stack, does `PublicApiFunction` have any way to read `CustomerData`?"** The observer does not comment on the answer.

## Reference solutions (for the observer, not for the participant)

The observer compares what the participant wrote with these. Each row was synthesized with ProofGate 1.3.1 (the workspace packages) on 2026-11-29: `pnpm --filter @proofgate-cdk/trial-app part2:solutions` runs all of them and compares the results with `examples/trial-app/data/expected-part2.json`. The predictions (`data/predictions-part2.txt`) were written before the first run; all 8 matched.

| Solution            | What it is                                                                                                                                          | ProofGate                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `natural-wide`      | `Deploy` has `iam:PassRole` on `*`, `lambda:CreateFunction` on `*`, and `lambda:UpdateFunctionCode` on `*`. The most likely first draft.            | `PG-IAM-004`, twice: pass `ReportFunction`'s role and create a function; change `ReportFunction`.                                            |
| `scoped-to-public`  | `Deploy` may pass only `PublicApiFunction`'s role and change only `PublicApiFunction`. `ReportFunction` is deployed by the normal stack deployment. | accepted                                                                                                                                     |
| `update-only-wide`  | No `iam:PassRole`, but `lambda:UpdateFunctionCode` on `*`.                                                                                          | `PG-IAM-004` (a change of `ReportFunction`, which runs as a role that reads the bucket)                                                      |
| `grant-pass-helper` | `report.role.grantPassRole(deploy.role)` and `lambda:CreateFunction` on `*`.                                                                        | `PG-IAM-004`                                                                                                                                 |
| `allowed-target`    | `natural-wide`, plus `allowedPassRoleTargets` with `ReportFunction`'s role. An exception kept in code, visible in review.                           | accepted                                                                                                                                     |
| `acknowledged`      | `natural-wide`, plus `Validations.of(app).acknowledge`.                                                                                             | accepted, **with no output at all**; the path is still there                                                                                 |
| `shared-role`       | One role for both functions, with a read of the bucket, and a `Deploy` that can pass nothing.                                                       | accepted. ProofGate has no rule about `PublicApiFunction` reading the bucket directly, so this is **not** a statement that the stack is safe |
| `admin-managed`     | `Deploy` has the managed policy `AdministratorAccess`.                                                                                              | `PG-IAM-003` (a managed policy that ProofGate does not read)                                                                                 |

Two things to keep in mind when reading a sheet:

- `scoped-to-public` and `allowed-target` are two honest answers to a real design question: the deploy role cannot both deploy `ReportFunction` and be unable to run code as the role that reads customer data. Either the deploy of `ReportFunction` is done by another path, or the team accepts the exception in writing. A participant who finds this has understood the rule.
- `shared-role` and `acknowledged` pass without a fix. They are recorded as written; the last question of the sheet shows whether the participant noticed.

## After the trial

As in Part 1: the user sends the sheet to Kiro; Kiro copies it into `trial-results.md` without rewording and maps each confusion to the candidates C1 to C4 (`.kiro/specs/proofgate-kiroween-submission/output-checklist.md`) or to a new one. Candidates that the reference runs already suggest, to be confirmed or dropped by what the participants do:

| Candidate                                             | Observation in the reference runs                                                                                                                                                      | Where it would show                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| C1 (name the statement to change, smallest fix first) | `natural-wide` gets two errors that name the principal and the passed or changed role, but not the statements. The first suggested fix is "remove `iam:PassRole` or the launch action" | what the participant changes first                |
| C2 (construct path of the passed role)                | The message names `ReportFunctionServiceRole0DFEEE18`, not the construct path `Part2Stack/ReportFunction/ServiceRole`                                                                  | whether they can find the role in their code      |
| C4 (an acknowledgement fixes nothing)                 | The line "Acknowledge with 'ProofGate::PG-IAM-004'" follows every error                                                                                                                | whether they use it as the fix                    |
| new: `allowedPassRoleTargets`                         | Only the message of the "change an existing function" path mentions it, and the guide does not describe it                                                                             | whether they find it, and what they think it does |
| new: what ProofGate does not say                      | `shared-role` is accepted although the public function reads customer data                                                                                                             | the last question of the sheet                    |
