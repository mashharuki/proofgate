---
marp: true
theme: minorun-dark
paginate: true
transition: fade
---

<style>
/* English edition: Latin text in a plain sans-serif. */
section, header { font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif; }
/* 章の名札は右上に小さく置く。 */
header {
  position: absolute;
  top: 22px;
  left: auto;
  right: 72px;
  font-size: 17pt;
  color: #7fe3f5;
  letter-spacing: 0.04em;
}
/* 図が主役のスライド。見出しの下の空きの中央に大きく置く。 */
section.image-full {
  padding-top: 2.6rem;
}
section.image-full p:has(img),
section.image-full .fig {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 450px;
  margin: 0;
}
section.image-full img {
  max-height: none;
}
section.image-full .fig svg {
  display: block;
  width: var(--w, 1180px);
  height: auto;
}
section.image-full .lead {
  margin: 0 0 20px;
  text-align: left;
  color: #ffffff;
  font-size: 24pt;
}
/* 表紙。関門のイラスト、題名、帯の中の副題を、帯の境目にまたがらせない。 */
section.top h1 {
  position: absolute;
  top: 215px;
  left: 0;
  right: 0;
}
section.top p {
  position: absolute;
  top: 520px;
  left: 0;
  right: 0;
}
section.top p:has(img) {
  top: 40px;
}
section.top .fig {
  position: absolute;
  top: 40px;
  left: 50%;
  margin-left: -110px;
  width: 220px;
}
/* 補足スライド。表は地を塗らず、罫だけ。 */
section.appendix table { display:table !important; width:100% !important; border-collapse:collapse !important; background:transparent !important; border:none !important; margin-top:36px; }
section.appendix table thead, section.appendix table tbody, section.appendix table tr { background:transparent !important; border:none !important; }
section.appendix table th { background:transparent !important; color:#a09aa4 !important; font-weight:600; font-size:18pt; letter-spacing:.06em; text-align:left; padding:0 .7em .55em; border:none !important; border-bottom:1px solid #3a3640 !important; }
section.appendix table td { background:transparent !important; color:#e9e6ec !important; font-size:20pt; padding:.7em .7em; line-height:1.4; border:none !important; border-bottom:1px solid #221f28 !important; white-space:nowrap; }
section.appendix table tr:last-child td { border-bottom:none !important; }
section.appendix table td:first-child { color:#7fe3f5 !important; font-weight:700; font-family:'SF Mono',Menlo,monospace; }
section.appendix table tr:nth-child(2) td { background:rgba(255,226,120,.12) !important; }
</style>

<!-- _class: top -->

<!-- _paginate: false -->

![w:220](images/en/s1-cover.svg)

# ProofGate

Stop IAM escalation paths at synth

---

<!-- _class: image-full -->

<!-- _header: Problem -->

# Each permission looks ordinary

![w:1180](images/en/s3-ordinary.svg)

---

<!-- _class: image-full -->

<!-- _header: Problem -->

# Existing tools report per policy

![w:1100](images/en/s4-tools.svg)

---

<!-- _class: image-full -->

<!-- _header: Problem -->

# Four conditions make a path

![w:1180](images/en/s5-four.svg)

---

<!-- _class: image-full -->

<!-- _header: Approach -->

# Two implementations must agree

<p class="lead">For iam:PassRole paths, Lean also computes the result from the model and compares it with TypeScript's.</p>

![w:1180](images/en/s7-agree.svg)

---

<!-- _class: image-full -->

<!-- _header: Approach -->

# What we do not understand does not pass

![w:1180](images/en/s8-failclosed.svg)

---

<!-- _class: image-full -->

<!-- _header: Verification -->

# Four ways of checking

![w:1180](images/en/s13-checks.svg)

---

<!-- _class: image-full -->

<!-- _header: Verification -->

# Tried on 91 public escalation paths

![w:1100](images/en/s9-verify.svg)

---

<!-- _class: image-full -->

<!-- _header: Verification -->

# Bugs in our own releases, found and fixed

![w:1180](images/en/s14-bugs.svg)

---

<!-- _class: image-full -->

<!-- _header: Summary -->

# Stop each path before deployment

![w:900](images/en/s10-summary.svg)

---

<!-- _class: crosshead -->

# Once blocked, how do you fix it?

---

<!-- _class: image-full -->

<!-- _header: Appendix -->

# Threats become rules, from public cases

<p class="lead">When in doubt, we err toward more findings.</p>

![w:1180](images/en/s11-threat.svg)

---

<!-- _class: image-full -->

<!-- _header: Appendix -->

# The Lean model is built from the template

<p class="lead">Syntax we cannot read stays out of the model and stops with PG-IAM-003.</p>

![w:1180](images/en/s12-model.svg)

---

<!-- _class: image-full -->

<!-- _header: Appendix -->

# From template to Lean check

![w:1180](images/en/s6-pipeline.svg)

---

<!-- _class: image-full -->

<!-- _header: Appendix -->

# Four conditions together: UNSAFE

<p class="lead">For iam:PassRole paths, Lean computes these four conditions from the model. For the two other shapes, Lean checks Booleans that TypeScript computed.</p>

![w:1180](images/en/s7-booleans.svg)

---

<!-- _class: appendix -->

<!-- _header: Appendix -->

# Rule IDs

| Rule ID | What it finds | Example |
| --- | --- | --- |
| PG-IAM-003 | Unreadable syntax, or a disagreement | Fails closed |
| PG-IAM-004 | A path to a protected S3 bucket | Pass, launch, S3 |
| PG-IAM-005 | A role that can change IAM itself | Grants itself access |
