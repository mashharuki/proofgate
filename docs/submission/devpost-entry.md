# Devpost entry: text for each field

Paste each block into the field of the same name. Submitted version: 1.3.2 on npm. Revised on 2026-12-04 (policy B-1 of `brushup-plan.md`): the main text stays true for what a judge can install from npm; what `main` adds after 1.3.2 is in one marked block, "After submission", in the field "What it does". Every number comes from a document or a measurement in this repository (see `description.md`, `kiro-usage.md`, and `brushup-plan.md`).

## Short description (the one line under the title; the user's text of 2026-11-30 is replaced on 2026-12-04)

Today: "ProofGate is a formally verified security tool for AWS CDK. It detects unintended IAM access paths to protected S3 buckets and blocks unsafe deployments. Its findings are verified using Lean 4."
Proposed (170 characters, counted with `wc -m`; Devpost cuts at 200). It keeps the claim to what Lean proves, which a careful judge can check:

```text
A CDK plugin that stops IAM paths to the S3 buckets you protect, in cdk synth. For the iam:PassRole path Lean 4 computes the findings and a theorem ties them to the rule.
```
## Elevator pitch (200 characters at most; this one has 197)

Same as the short description if the field is the same one on the form; otherwise keep:

```text
A CDK plugin: you declare which S3 buckets must stay out of reach, and it stops any IAM path to them (Lambda, ECS, EC2, CodeBuild and more) in cdk synth. Lean 4 computes and checks the findings.
```
## About the project (Markdown)

```markdown
## What it does

A CDK change can pass synthesis and still let someone read your customer data. One role may pass a role to Lambda, and may create Lambda functions. Another role can read a bucket. Each statement looks reasonable alone. Together, the first role can run code with the second role's access. Linters check statements one at a time, so they do not say "this principal can now reach this bucket through that role". That gap is what we wanted to close.

ProofGate is an AWS CDK validation plugin for platform and security engineers. During `cdk synth` it reads the synthesized CloudFormation, builds a small model of roles, policies, trust, and the protected buckets, and stops the synthesis when a principal can reach a protected S3 bucket through another role. The message names the principal, the role, the service, and the bucket, with a suggested fix.

It reports three findings: `PG-IAM-004` (a path through `iam:PassRole` and one of 879 launch actions, or through a change of an existing Lambda function, CodeBuild project, or state machine), `PG-IAM-005` (a role that can change IAM itself), and `PG-IAM-003` (anything it cannot read, which is rejected and never assumed safe).

The demo needs no AWS account. On one stack: plain `cdk synth` exits 0; with ProofGate it exits 1 with `PG-IAM-004`; remove one `iam:PassRole` statement (8 lines); with ProofGate it exits 0. Every CI run of the repository shows the four steps.

**After the submission (on `main`, not in the published 1.3.2).** The repository has moved on since the video was recorded. Eight more resource types that run as a role are checked (EC2 instances, launch templates, ECS task definitions, SageMaker notebooks, App Runner, Batch, Bedrock AgentCore), a role that can create credentials for an IAM user is reported, and a new rule `PG-IAM-006` reports a protected bucket that anyone on the internet can reach: the guest role of a Cognito identity pool, or a bucket policy with `Principal: "*"`. Of the 91 pathfinding.cloud paths 78 are reported on `main` (60 by 1.3.2). Every change only adds findings or rejections. The package on npm is still 1.3.2; the changes are listed under "Unreleased" in `CHANGELOG.md`, and what is still missed is listed in `docs/COVERAGE.md`.

## How we built it

We built it in Kiro IDE with nine specs (requirements, design, tasks, with checkpoints where Kiro stops), steering files that state the invariants as rules Kiro must not break (Fail Closed; TypeScript and Lean must agree; never describe Lean as proving IAM itself; a correction may only add findings), a quality-gate hook, and the AWS Documentation and AWS MCP servers.

The pipeline has four parts. An extractor reads the CloudFormation and builds a typed model; anything it does not support is rejected with its JSON path. A generator writes the model as a Lean 4 module. For the `iam:PassRole` path, Lean computes the findings itself, and the computation is proved equal to a rule written over AWS request strings. Lean's kernel checks that its list equals the TypeScript list for each stack. If they differ, or Lean cannot run, the stack is rejected.

A concrete case of the spec loop, from after the submission: for the rule on public bucket policies we wrote the requirement and the predicted result of eight stacks first, then 26 failing tests, then the code. Three of the eight stacks were still accepted after the extractor change. The predictions were right, and our plugin skipped every model that had no IAM role. We wrote the tests for that gap first, saw them fail, and fixed it. The log of each session, with the failures, is in `.kiro/steering/kiroween.md`.

We stitched together parts that are not usually combined: the CDK validation plugin API, the Lean 4 theorem prover, tables generated from the AWS Service Reference (879 launch actions), the 91 escalation paths of Datadog's pathfinding.cloud as a benchmark, and an independent test oracle checked against 58 decisions of the real IAM engine.

## Challenges we ran into

- **Making Lean's check more than a formality.** Before 1.3.0, Lean only took the AND of four Booleans that TypeScript had computed, so "TypeScript and Lean agree" was close to empty. We moved the computation into Lean and stated the rule over strings first. That exposed a real false negative in our published 1.2.0: an `iam:PassRole` Resource without `:role/`, such as `arn:aws:iam::123456789012:*`, was never read as naming a role.
- **Scale.** The kernel check became very slow with many roles that can pass each other. 1.3.0 could keep `cdk synth` waiting for ever. 1.3.1 added time limits that end in a rejection, never in a pass.
- **Real CDK output.** A fictional shop application written the ordinary way showed that a Step Functions `EcsRunTask` made CDK write `Fn::Select`, and 1.3.1 rejected the whole stack. 1.3.2 reads it.
- **Our own oracle.** It read `*` in an ARN differently from AWS. We found it by checking against decisions of the real IAM engine.

## Accomplishments that we're proud of

- Three bugs in our own published releases (1.2.1, 1.3.1, 1.3.2), found by our own checks, fixed and released.
- Predictions written and committed before each run: 84 realistic CDK stacks up to 1.3.2 (113 on `main`), the 91 pathfinding.cloud paths, and a 27-variant application. Two predictions were wrong (RS-70 and, on `main`, RS-98: a `*` in an ARN pattern may stand for a colon) and we corrected the record instead of hiding it. On `main`, the predictions also exposed four gaps of our own implementation before they were merged.
- Generated tests found 532 missed paths in an early version. Two bugs caused them, and both are fixed.
- 60 of the 91 pathfinding.cloud paths are reported by the published 1.3.2 (46 of 47 that pass a role), and 78 on `main`. This reproduces the preconditions of each path in a two-role model; it does not show working attacks. On the 27-variant application, 14 of 15 dangerous variants are found and no safe variant is rejected.

## What we learned

- Writing the rule as a specification before the implementation finds bugs that the implementation hides.
- Spec checkpoints made Kiro stop where its own plan was wrong, and steering rules kept later sessions from reversing decisions.
- Measure at scale early, and make every fix one-directional: it may add findings or rejections, never turn an unsafe result into a safe one.
- Lean proves a property of the model that TypeScript builds. It does not prove IAM or CloudFormation semantics, and we say so everywhere.

## What's next for ProofGate

- Trials with CDK users who were not involved in building it (the protocol is in the repository; no results yet).
- Protected resources other than S3, and the conditions of resource policies (today a public bucket policy statement with a condition is rejected, not evaluated).
- Paths across stacks, role chains, and data perimeters, which are not modeled today.
- A release of what `main` adds (the next minor version) and a faster way to compute the findings in Lean, which needs the equality proof to be redone.
```
## "Try it out" links

- https://github.com/mashharuki/proofgate
- https://mashharuki.github.io/proofgate/ (after the Pages deploy; see the notes below)
- https://www.npmjs.com/package/@proofgate-cdk/cdk-plugin

## Project media (up to 15; JPG, PNG or GIF, 5 MB at most; 3:2)

The eight files in `docs/submission/media/` are 1440 x 960 (3:2), 40 to 100 KB each. Suggested order (the first is the gallery image):

1. `01-landing.png`: the landing page.
2. `02-demo-output.png`: the demo stack, rejection and pass.
3. `03-four-conditions.png`: the four conditions of a path.
4. `04-two-implementations.png`: two implementations that must agree.
5. `05-four-checks.png`: how it was checked.
6. `06-bugs-found.png`: three bugs found in our own releases.
7. `07-91-paths.png`: the 91 public paths.
8. `08-limits.png`: what is not covered yet.

The slides carry illustrations from irasutoya.com (image 05 and the appendix), used as a part of the design under the site's terms (20 illustrations or fewer per work, and the video must stay within the same limit).

## Video demo link

https://youtu.be/4JCRq6Zv5I0 (public on YouTube, 2 min 33 s, title "Kiroween2026 ProofGate demo").

## Category

Frankenstein.

## Sponsor / special prizes

Decide on the Devpost page. I do not know the list of prizes of this hackathon; choose only a prize whose condition the project meets.

## Public GitHub repo URL

https://github.com/mashharuki/proofgate

Check before submitting (from the field's note):

- The repository is public, and the About box shows the license (Apache-2.0; the `LICENSE` file is at the root).
- `/.kiro` is at the root and is not in `.gitignore` (checked: it is not).
- Skeleton Crew does not apply (one product, not two apps).

## URL to a working demo, hosted application, or test build

https://mashharuki.github.io/proofgate/ (the landing page and quick start). The test build is a GitHub Codespace of the repository: https://github.com/mashharuki/proofgate (Code, Codespaces, Create codespace on main). No account of ours and no AWS account is needed.

## Testing instructions or credentials

```text
No credentials are needed. Nothing is deployed and no AWS account is used.

Option A (about 4 minutes, in the browser):
1. Open https://github.com/mashharuki/proofgate, choose Code > Codespaces > Create codespace on main.
2. Wait until the terminal prints "Ready." (about 3.5 minutes; a GitHub account is required).
3. Run: node scripts/demo-fix.mjs --app-dir ~/proofgate-npm-demo
   Expected: step 1 plain synth exit 0; step 2 synth with ProofGate exit 1 with PG-IAM-004 and
   "ProofGate version in the CDK report: 1.3.2"; step 3 removes one statement; step 4 exit 0.
   The run takes under a minute.

Option B (no setup): open the latest run of the "CI" workflow in the Actions tab and read the job
"Demo with the published npm version". It runs the same four steps on the npm package 1.3.2.

Option C (your own stack): docs/GETTING_STARTED.en.md, section 9, and the quick start on the site.
Node.js 26 or later and Lean 4 (elan) are required for a local run.
```

## How the project meets the main technology requirement (Kiro)

```text
ProofGate was developed in Kiro IDE from 2026-11-18. Kiro CLI, Web, and Crew were not used. The usage log, with one row per session and with failures included, is .kiro/steering/kiroween.md; the write-up is docs/submission/kiro-usage.md.

- Specs: nine specs with requirements, design, and tasks under .kiro/specs/ (requirements.md, design.md, tasks.md), each with checkpoints where Kiro stops and the user approves. They produced the independent oracle and generated tests, the realistic-stack runner, the Lean evaluator and its proofs, the new rules (PG-IAM-004 beyond Lambda, PG-IAM-005), and the submission itself.
- Steering: seven files under .kiro/steering/. The most useful rules: Fail Closed; TypeScript and Lean must agree; never describe Lean as proving IAM; a correction may only add findings. security.md lists every decided matching rule with its date and evidence.
- Hooks: .kiro/hooks/proofgate-quality-gate.json (trigger PostTaskExec) runs lint, knip, typecheck, tests, and the package check after a spec task. Kiro also ran the same script directly after tasks and it caught real failures; the log does not show whether the hook fired on its own, so we do not claim it.
- MCP: the AWS Documentation MCP server and the AWS MCP Server (IAM, S3, CloudFormation and Lambda documentation; SimulateCustomPolicy for the 58 real IAM decisions; the AWS Service Reference behind the generated tables), and Serena (project memory and code navigation). Context7 and Codegraph are configured, but the log does not record their use.
- Sub-agents: three research sub-agents ran in parallel once (incidents, privilege-escalation catalogues, a maturity model); they led to the pathfinding.cloud benchmark and two new path classes.
- Not used: Kiro's built-in property-based testing (we wrote an in-repository harness, because per-value shrinking conflicts with batched Lean runs), custom agents, and powers.

Pre-existing work and third-party material:
- The first commits of the repository (2026-11-16 and 17) are a small prototype that was written before we adopted Kiro. All work from 2026-11-18, including every spec, the Lean evaluator, the rules, the tests, the documents, and the npm releases 1.1.0 to 1.3.2 listed in CHANGELOG.md, was done in Kiro IDE. The repository's first commit is inside the submission period.
- No boilerplate or starter kit. Libraries: aws-cdk-lib, TypeScript, Lean 4 core (no Mathlib), Vitest, Biome, Knip, jscpd, and Docusaurus for the landing page.
- Data: the AWS Service Reference (to generate the launch-action tables) and Datadog's pathfinding.cloud (Apache-2.0, in tests/data/pathfinding-cloud).
- The slides use illustrations from irasutoya.com under its terms.
```

## Notes for the submitter

- **The prototype sentence (decided on 2026-11-29: keep it).** At Checkpoint 6 (2026-11-23) you asked to drop the statement about the prototype from the write-ups. I kept one sentence of it here, because this field asks to disclose pre-existing work, and the commit history shows the commits of 2026-11-16 and 17. If you remove it, a judge who reads the history may find the gap on their own. The decision is yours.
- **The Pages site.** The link works only after the pull request of the site is merged and Settings > Pages > Source is set to GitHub Actions. If you do not want to use it, replace the demo URL with the Codespace instructions.
- **The video.** Upload it to YouTube as public (R11) and add the link in the video field.
- **A phone.** I did not check the site on a phone.
