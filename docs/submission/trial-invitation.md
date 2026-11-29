# Invitation to participants and the plan of a session

Japanese version: [trial-invitation.ja.md](trial-invitation.ja.md). The user (the author of ProofGate) is the observer. Only the message of section 1 goes to a participant. The protocol is `trial-protocol.md`, Part 2 is `trial-part2.md`, the sheet is `trial-sheet.md`.

## 1. The message (sent to the participant)

> **Subject: Could you try an AWS CDK tool with me? (about 90 minutes, screen share)**
>
> Hi ...,
>
> I am looking for people who have written or reviewed AWS CDK code to try a tool I am building, ProofGate. Could you help?
>
> **What ProofGate is.** A check that runs inside `cdk synth`. IAM permissions that look fine one by one can add up to a path to a protected S3 bucket. ProofGate finds such a path before deployment and stops the synthesis. It uses the Lean 4 theorem prover. (It is my entry for the Kiroween 2026 hackathon.)
>
> **What I ask you to do.**
> 1. Follow a guide: make ProofGate reject a stack that I prepared, fix it, and see it pass (Part 1).
> 2. Write a small CDK stack yourself and get ProofGate to accept it (Part 2).
>
> The tool and the guide are being tested, not you. The places where you hesitate or go wrong are the information I want most.
>
> **How the session goes (a slot of 90 minutes; I expect about 60).**
> - Setup (5 to 10 minutes): you open a GitHub Codespace in the browser; nothing is installed on your machine.
> - Part 1 (15 to 20 minutes), Part 2 (up to 30 minutes), and a few questions at the end (about 5 minutes).
> - Please think aloud while you work. I only watch, and I cannot answer questions about ProofGate or CDK (please use the guide).
>
> **What you need.**
> - A GitHub account (a free one is enough; the session uses about 2 core-hours of the free Codespaces quota).
> - A browser, and a way to share your screen (Zoom, Meet, ...).
> - No AWS account. Nothing is deployed and no credentials are used.
>
> **What I record.** I take notes (your words, the code you change, the times). I do not record the screen (we can talk about it if you prefer). The results go into the hackathon submission as "participant 1" and "participant 2". You can decide later whether your name, your words, or snippets of your code may be quoted. You can stop at any time.
>
> **When.** Please send me a few times on Monday 11/30 or Tuesday 12/1. Because of the submission deadline, 12/1 or earlier would help me a lot.
>
> Thank you,
> ...

## 1b. Short version (for a chat or a direct message; send the full text of section 1 after the person agrees)

> Hi ___, I am looking for people to try "ProofGate", a tool for AWS CDK, on a screen share (60 to 90 minutes). Some experience of writing CDK is enough. No AWS account is needed; it runs in GitHub Codespaces in the browser (a free GitHub account is required). The tool and its guide are being tested, not you. Could you do 11/30 (Mon) or 12/1 (Tue)? Tell me the times that suit you, and I will send the details.
## 2. What the participant gets at the start of the session

Not before the start (the setup time is measured from the moment the guide is opened).

1. The repository: https://github.com/mashharuki/proofgate
2. The guide: https://github.com/mashharuki/proofgate/blob/main/docs/GETTING_STARTED.en.md (or `GETTING_STARTED.md` in Japanese)
3. The Part 1 task, word for word (`trial-protocol.md`, "What the participant gets", item 2).

The Part 2 task (`trial-part2.md`) is given after Part 1 is finished.

## 3. Before the session (the observer, by the day before)

- [ ] `main` is at 1.3.2 (`packages/cdk-plugin/package.json`).
- [ ] With a GitHub account that is not yours, "Create codespace on main" works. The repository is public; as I understand GitHub's behavior (not tested here), a person without write access gets a fork in their own account when they create a codespace. Check once that the guide works in a forked codespace. If it does not, the participant starts at sections 1 and 2 of the guide on their own machine (the setup time is longer).
- [ ] In a new codespace, step 2 of `node scripts/demo-fix.mjs --app-dir ~/proofgate-npm-demo` prints `ProofGate version in the CDK report: 1.3.2`.
- [ ] Two sheets (`trial-sheet.md`) and a clock for the start and end times.
- [ ] The table of reference solutions of `trial-part2.md` at hand (not shown to the participant).
- [ ] A test of the screen share.

## 4. Timetable

| About        | What to do and say                                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00         | Greet. The purpose: the tool and the guide are tested, not the person. "Please think aloud." "I cannot answer questions about ProofGate or CDK; please use the guide." Ask for consent (section 5). Start the sheet (CDK experience, machine, version). |
| 0:05         | Give the repository and guide links. Write the setup start time. The participant follows section 0 (Codespace). Help only with problems that the guide does not cover (network, disk), and write the help down.                                         |
| 0:10 to 0:15 | When the setup is done, write the end time. Give the Part 1 task, word for word. Write the task start time.                                                                                                                                             |
| to 0:35      | Part 1. Say only "Please use the guide". Fill in the sheet (where they looked first, the three questions, the change, any acknowledgement, misreadings, questions).                                                                                     |
| to 0:40      | The three questions at the end of Part 1 (who would use this, what it stopped, how they fixed it), word for word.                                                                                                                                       |
| to 0:45      | Give the Part 2 task. Write the start time. Stop after 30 minutes.                                                                                                                                                                                      |
| to 1:15      | The last question of Part 2: "In your final stack, does `PublicApiFunction` have any way to read `CustomerData`?" Write the answer word for word. No comment.                                                                                           |
| to 1:20      | Anything else they want to say. Thank them. Confirm again how their name and quotes may be used.                                                                                                                                                        |

## 5. Consent (asked aloud or in writing; written on the sheet)

- [ ] They agreed to notes being taken.
- [ ] The results may be quoted in the submission (as "participant 1 / 2").
- [ ] Their words and snippets of their code may be quoted. / Please do not quote them.
- [ ] Their name may be used. / Please do not use it.
- [ ] They were told that they can stop at any time.

## 6. Afterwards

- Send the sheets (text or photo) to Kiro. Kiro copies them into `trial-results.md` without rewording (a sheet in Japanese is kept as written, with an English translation marked as a translation) and maps each confusion to C1 to C4 or to a new candidate.
- A product change would be released as 1.3.3 (1.3.2 is already published), by 12/2. So the first result should arrive by 12/1 to leave time to decide.
- Thank the participants, and tell them after the submission that their results were used.
