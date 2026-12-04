# Plan: tidy `docs/` and `slides/` for the open-source repository (2026-12-04)

Written on 2026-12-04 at the user's request ("keep only the minimum for OSS"). **Nothing has been moved, renamed, or deleted.** This file is an inventory, a proposal, and an order of work. The decision on timing is in section 1.

## 1. When to do it: after the judging, not now

The links below are used by the submission and keep being used while the judges read it, which goes on after the deadline (Dec 4, 2:00 PM Pacific = Dec 5, 07:00 JST):

- `README.md` and `README.ja.md` link `slides/out/deck.pdf` and `slides/out/deck.en.pdf`, `docs/submission/kiro-usage.md`, and eight other files of `docs/` (nine links to `docs/` in all).
- The Devpost text and the site link `docs/GETTING_STARTED.en.md`, `docs/COVERAGE.md`, `CHANGELOG.md`, and the repository.
- The video (already uploaded) and the text of the Devpost entry say that the usage log and `kiro-usage.md` are in the repository.

Moving a file now breaks a link that a judge may click. Git keeps every file in its history, so waiting loses nothing. Recommended order: (1) finish the submission fixes; (2) wait until the result of the hackathon is out, or at least until the deadline has passed and the user has checked every link of the Devpost page from a logged-out browser; (3) do the tidy-up in the steps of section 4, each as its own pull request.

What can be done safely **now** is only what no outside page links: section 4, step 0.

## 2. Inventory (counted on 2026-12-04)

Sizes are the size of the files in the working tree.

### `slides/` (12 MB; the biggest part of the repository's documents)

| Path                                                    | Size             | What it is                                                          | Linked from               |
| ------------------------------------------------------- | ---------------- | ------------------------------------------------------------------- | ------------------------- |
| `slides/out/deck.pdf`, `slides/out/deck.en.pdf`         | 3.8 MB, 1.3 MB   | the two decks, built                                                | README (both languages)   |
| `slides/out/deck.html`, `slides/out/deck.en.html`       | 1.3 MB each      | the same decks as HTML (with animation)                             | nothing outside `slides/` |
| `slides/out/deck-anim.md`, `slides/out/deck-anim.en.md` | 1.2 MB each      | an intermediate file of the build (Marp source with inlined images) | nothing                   |
| `slides/build.py`                                       | 41 KB            | builds everything above from `deck.md`                              | the slides' own notes     |
| `slides/deck.md`, `slides/deck.en.md`                   | 5 KB each        | the source of the decks                                             | `build.py`                |
| `slides/deck-notes.md`, `slides/narration.md`           | 18 KB, 10 KB     | speaker notes and the narration of the video                        | the video script          |
| `slides/fetch-irasutoya.py`                             | 3 KB             | downloads the illustrations the decks use                           | `build.py`                |
| `slides/images/`                                        | 2.3 MB, 17 files | images of the decks                                                 | the build                 |
| `slides/theme/minorun-dark.css`                         | 5 KB             | the Marp theme                                                      | the build                 |

### `docs/` (4.4 MB)

| Group                  | Files                                                                                                                      | Size                | For whom                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------ |
| Guides                 | `GETTING_STARTED.md`, `GETTING_STARTED.en.md`, `ADOPTION.md`, `DEVELOPMENT.md`                                             | 21 + 16 + 10 + 7 KB | users and contributors               |
| Reference              | `SUPPORTED_IAM.md` (59 KB), `ASSUMPTIONS.md` (30 KB), `PROOFS.md` (31 KB), `architecture.md` (3 KB), `COVERAGE.md` (17 KB) | 140 KB              | users who need exact behavior        |
| Evidence of the checks | `REAL_STACKS.md`, `REAL_STACKS.en.md`                                                                                      | 50 + 45 KB          | people who want to verify the claims |
| Submission             | `docs/submission/` (16 Markdown files + `media/`: 8 images)                                                                | 852 KB              | the Kiroween judges, the author      |
| Images                 | `docs/images/`                                                                                                             | 3.2 MB, 2 files     | the README or the guide              |

`.DS_Store` files exist in the working tree but are ignored by `.gitignore` and are not tracked: nothing to do.

### What is heavy for a reader

- `SUPPORTED_IAM.md` and `REAL_STACKS*.md` are the longest files. Both grew by one section per step (the paths without `iam:PassRole`, self-escalation, the four steps after 1.3.2). They mix a description of the current behavior with the history of how it was decided.
- Every reference file is written in Japanese with English next to each paragraph (a rule of this repository: Japanese is kept, English is added). That doubles the length and is the reason for the two `REAL_STACKS` files.
- `docs/submission/` holds 16 Markdown files; nine of them are the trial of the tool by outside users (`trial-*`), which has not been run yet (no results).

## 3. Proposal: three tiers

The aim is that someone who finds the repository on GitHub sees, in this order, what to read to use it, to trust it, and to change it; and that the material of the hackathon is kept, in one place, without crowding the rest.

### Tier 1: keep in `docs/` (what an open-source user needs)

| File                                          | Why                                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GETTING_STARTED.md`, `GETTING_STARTED.en.md` | the first thing a new user needs (also used by the Codespace)                                       |
| `ADOPTION.md`                                 | how to introduce it into an existing app                                                            |
| `SUPPORTED_IAM.md`, `ASSUMPTIONS.md`          | the exact behavior and the trust boundary: the pages a security engineer reads before relying on it |
| `PROOFS.md`                                   | what Lean does and does not prove (the claim the project is built on)                               |
| `COVERAGE.md`                                 | the known gaps; also the roadmap                                                                    |
| `DEVELOPMENT.md`, `architecture.md`           | for contributors                                                                                    |

Merge `architecture.md` (3 KB) into `DEVELOPMENT.md` or into the README section on the approach; it is too short to stand alone.

### Tier 2: keep but move out of the way: `docs/evidence/`

- `REAL_STACKS.md`, `REAL_STACKS.en.md` become `docs/evidence/real-stacks.md` and `real-stacks.en.md`. They are the record of the validation (113 Patterns, predictions, results). Valuable for trust, not needed to use the tool. Keep the links in README and `PROOFS.md` updated.
- Optionally cut the English file: a reader who needs the English text can read the tables, which are already English in both files. Do this only if the user agrees to break the rule "add English next to Japanese, never instead".

### Tier 3: the hackathon material: `docs/submission/` stays together

Keep the folder name, because the Devpost text, the video description, and the README point to it. Inside it:

- **Keep as is** (judges read them): `kiro-usage.md`, `devpost-entry.md`, `description.md`, `video-script.md`, `comparison.md` (cdk-nag comparison), `media/`.
- **Archive after the judging**: `brushup-plan.md` and this file (working notes of the last days), and the nine `trial-*` files (the outside-user trial, no results yet) into `docs/submission/archive/` or delete them if the trial will not be run. `trial-results.md` is referenced by ten files (counted with `grep -rl`), so update those links in the same pull request.
- The Japanese copies of the trial documents (`trial-invitation.ja.md`, `trial-part2.ja.md`, `trial-protocol.ja.md`, `trial-sheet.ja.md`) exist because the trial participants write Japanese; keep them with their English originals.

### `slides/`: shrink to the sources, publish the decks as release assets

- Keep in Git: `deck.md`, `deck.en.md`, `build.py`, `theme/`, `fetch-irasutoya.py`, `deck-notes.md`, `narration.md`, and `images/` (2.3 MB, needed for the build).
- Stop tracking the generated files `slides/out/*.html` and `deck-anim*.md` (4.7 MB, nothing links them, `build.py` recreates them). Add `slides/out/*.html` and `slides/out/deck-anim*.md` to `.gitignore`.
- Keep the two PDFs because the README links them and the Devpost media come from them. Later, publish them as assets of a GitHub release and link the release; then `slides/out/` can be ignored entirely. Do not change the links before the judging ends.
- The illustrations of irasutoya.com are used under the site's terms (20 or fewer per work). Keep `fetch-irasutoya.py` and the note in `docs/submission/devpost-entry.md` so that the terms stay visible.

Expected effect: `slides/` goes from 12 MB to about 7 MB now (without the 4.7 MB of generated HTML and intermediate Markdown), and to about 2.5 MB after the PDFs move to a release. `docs/` loses about 1 MB of working notes and trial files from the root of the reading path.

## 4. Order of work (each step is one pull request)

Do step 0 now if the user wants; the others after the judging.

| Step | Work                                                                                                                                                  | Breaks an outside link?                                                      |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 0    | Add `slides/out/*.html` and `slides/out/deck-anim*.md` to `.gitignore` and `git rm --cached` them (the files stay on disk; `build.py` recreates them) | No: no page links them                                                       |
| 1    | Merge `architecture.md` into `DEVELOPMENT.md`; fix the 4 links to it                                                                                  | No (the README does not link it)                                             |
| 2    | Move `REAL_STACKS*.md` to `docs/evidence/`; fix the links in the READMEs, the site, `PROOFS.md`, and the log                                          | Yes: README links it                                                         |
| 3    | Archive `brushup-plan.md`, `cleanup-plan.md`, and the `trial-*` files; fix the ten links to `trial-results.md`                                        | Yes only if a judge opened `docs/submission/trial-*`                         |
| 4    | Publish the two PDFs as release assets; link the release in the README; remove `slides/out/` from Git                                                 | Yes: README links the PDFs                                                   |
| 5    | Split `SUPPORTED_IAM.md` by shape (the PassRole path, paths without PassRole, IAM writes, public principals) and keep one index                       | Yes: 33 files link it; keep the old file as the index so that no link breaks |

Every step must keep `pnpm quality` green (the Markdown is formatted by Biome and the link targets are not checked, so grep every moved name afterwards) and the site build green (`packages/site` links five files of `docs/`).

## 5. Rules that the tidy-up must not break

- "Keep existing Japanese comments and documents; add English next to them, never instead of them." Removing the English file of `REAL_STACKS` or any Japanese text needs the user's decision.
- `.kiro/` stays committed and is not touched by this tidy-up (the submission needs it).
- No history is rewritten: files are moved with `git mv` and deleted in ordinary commits.
- `packages/*/README.md` is the npm page of 1.3.2 and is not changed.

## 6. Decisions needed from the user

1. Do the tidy-up after the judging (recommended), or only step 0 now?
2. Tier 2: move `REAL_STACKS*.md` to `docs/evidence/`? Cut the English copy, or keep both?
3. Tier 3: archive or delete the outside-user trial files, if the trial is not going to be run?
4. Should the two PDFs move to a GitHub release (step 4)?
