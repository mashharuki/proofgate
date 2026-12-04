import Link from "@docusaurus/Link";
import Layout from "@theme/Layout";
import styles from "./index.module.css";

const REPO = "https://github.com/mashharuki/proofgate";

const findings = [
  ["PG-IAM-004", "A principal can reach a protected S3 bucket through another role", "Pass a role to a service, or change a function that already runs as that role"],
  ["PG-IAM-005", "A role can change IAM itself", "Attach a policy to its own role, rewrite a trust policy, create a role"],
  ["PG-IAM-006", "Anyone on the internet can reach a protected bucket (on main, after 1.3.2)", "The guest role of a Cognito identity pool, or a bucket policy with Principal \"*\""],
  ["PG-IAM-003", "ProofGate cannot read the input, or its two implementations disagree", "Rejected, never assumed safe"],
];

const steps = [
  ["Extract", "Read the synthesized CloudFormation and keep the roles, statements, trusted services, and protected buckets. Unsupported syntax is rejected with its JSON path."],
  ["Compute", "Write the model as a Lean 4 module. For the iam:PassRole path, Lean computes the findings itself."],
  ["Compare", "Lean's kernel checks that its list equals the TypeScript list. A difference, or a Lean failure, rejects the stack."],
];

const checks = [
  ["58", "decisions of the real IAM engine compared with the rule"],
  ["2,000", "generated cases per run: independent oracle, TypeScript, and Lean"],
  ["113", "realistic CDK stacks on main (84 up to 1.3.2), with the expected result committed before each run"],
  ["78 of 91", "pathfinding.cloud escalation paths reported on main (60 by 1.3.2); preconditions, not working attacks"],
  ["14 of 15", "dangerous variants of a 27-variant shop application found, with no false alarm"],
];

export default function Home() {
  return (
    <Layout title="ProofGate" description="A pre-deployment gate for AWS CDK that stops IAM privilege-escalation paths to protected S3 buckets during cdk synth.">
      <header className={styles.hero}>
        <div className={styles.inner}>
          <h1>ProofGate</h1>
          <p className={styles.lead}>
            A check that runs inside <code>cdk synth</code>. It stops the synthesis when a principal can reach a protected S3 bucket through another role, and names the principal, the role, and the bucket.
          </p>
          <div className={styles.actions}>
            <Link className={styles.primary} to="/docs/quick-start">Quick start</Link>
            <Link className={styles.secondary} href={REPO}>GitHub</Link>
          </div>
          <pre className={styles.install}><code>npm install @proofgate-cdk/cdk-plugin</code></pre>
          <p className={styles.note}>Published version 1.3.2. Needs Node.js 26 or later and Lean 4 (elan). No AWS account is used. The repository's <code>main</code> is ahead of the published version; see the <Link href={`${REPO}/blob/main/CHANGELOG.md`}>CHANGELOG</Link>.</p>
        </div>
      </header>

      <main>
        <section className={styles.section}>
          <div className={styles.inner}>
            <h2>The demo stack</h2>
            <p>
              One role may pass another role to Lambda, and may create Lambda functions. The passed role can read the protected bucket. Each permission looks ordinary alone. Together they let the first role run code with the second role's access.
            </p>
            <pre className={styles.terminal}><code>{`$ cdk synth
exit 0

$ PROOFGATE=1 cdk synth
ProofGate: Lean certificate for VulnerableAppStack.template.json
           checked by the Lean kernel (decide +kernel)
ERROR DeveloperRole58EC5A58 can pass role ProtectedDataRoleCDFF69BA
      to lambda.amazonaws.com and launch it (lambda:CreateFunction);
      ProtectedDataRoleCDFF69BA trusts lambda.amazonaws.com
      and can access protected bucket
exit 1

# remove the iam:PassRole statement (8 lines)

$ PROOFGATE=1 cdk synth
exit 0`}</code></pre>
            <p className={styles.caption}>Output of version 1.3.2, lines wrapped. The wide Lambda permissions stay; ProofGate rejects the path, not wide permissions by themselves.</p>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.inner}>
            <h2>Findings</h2>
            <div className={styles.rows}>
              {findings.map(([id, what, detail]) => (
                <div className={styles.row} key={id}>
                  <code className={styles.id}>{id}</code>
                  <div>
                    <strong>{what}</strong>
                    <span className={styles.detail}>{detail}</span>
                  </div>
                </div>
              ))}
            </div>
            <p><Link to="/docs/findings">How to answer each finding</Link></p>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.inner}>
            <h2>How it works</h2>
            <ol className={styles.steps}>
              {steps.map(([name, text]) => (
                <li key={name}>
                  <strong>{name}</strong>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
            <p><Link to="/docs/how-it-works">What Lean checks, and what is trusted</Link></p>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.inner}>
            <h2>How it was checked</h2>
            <div className={styles.rows}>
              {checks.map(([value, text]) => (
                <div className={styles.row} key={value}>
                  <span className={styles.value}>{value}</span>
                  <span>{text}</span>
                </div>
              ))}
            </div>
            <p>
              Checks like these found three bugs in our own releases (fixed in 1.2.1, 1.3.1, and 1.3.2). After that, predictions committed before each new rule found four gaps of our own implementation, which were fixed before they reached <code>main</code>.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.inner}>
            <h2>Limits</h2>
            <p>
              Not modeled: service control policies, permissions boundaries, resource policies other than a public bucket policy, explicit deny, conditions (a public bucket policy with a condition is rejected, not evaluated), role chains, IAM users and groups, and paths across stacks. Lean checks a model that TypeScript builds from the template; it does not prove CloudFormation or IAM semantics.
            </p>
            <p><Link to="/docs/limits">All limits</Link>, and the <Link href={`${REPO}/blob/main/docs/COVERAGE.md`}>list of known gaps</Link></p>
          </div>
        </section>
      </main>
    </Layout>
  );
}
