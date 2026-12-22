import type { Metadata } from "next";
import Link from "next/link";
import {
  GrievanceContact,
  LegalPage,
  LegalSection,
} from "../../../components/legal-page";
import { LEGAL_LINKS, PROCESSORS, RETENTION } from "../../../lib/legal";

export const metadata: Metadata = {
  title: "Privacy notice",
  description:
    "What FinVerse collects, why, who receives it, how long it is kept, and your rights under the DPDP Act 2023.",
};

/**
 * Week 3 (20 Dec 2026): the privacy notice, written against the Digital
 * Personal Data Protection Act 2023. Its facts come from
 * docs/data-map.md, which is generated from the database schema.
 */
export default function PrivacyPage() {
  return (
    <LegalPage eyebrow="FinVerse / Legal" title="Privacy notice">
      <LegalSection title="Who this notice is from">
        <p>
          FinVerse is a personal finance tracker and stock research tool built
          as a student project. Under the Digital Personal Data Protection Act,
          2023 (DPDP Act), the FinVerse team decides why and how your personal
          data is used, and is responsible for it.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Account details:</strong> your name, email address, password
            (stored only as a hash) and, if you turn it on, your two-step
            sign-in secret (encrypted).
          </li>
          <li>
            <strong>What you enter:</strong> income and expense figures,
            transactions, budgets, goals, bills, stock holdings and your
            watchlist.
          </li>
          <li>
            <strong>AI conversations:</strong> your questions to FinVerse AI and
            the companion, its answers, facts you choose to save, and the
            numbers we check its answers against.
          </li>
          <li>
            <strong>Payments:</strong> order amounts and status, from Cashfree.
            We never see or store card or bank account numbers.
          </li>
          <li>
            <strong>Sign-in records:</strong> for each signed-in device, the IP
            address and browser, so you can see and sign out your devices.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Why we use it">
        <p>
          Only to run FinVerse for you: to sign you in, show your money and
          goals, compute your readiness score, explain your numbers with AI,
          remind you about bills, process payments you start, and keep your
          account secure. We do not sell your data, show you advertising, or use
          your data to train AI models.
        </p>
      </LegalSection>

      <LegalSection title="Who receives it">
        <p>
          These service providers process data on our behalf, only for the
          purpose listed:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          {PROCESSORS.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong> {p.what}.
            </li>
          ))}
        </ul>
        <p>Some of these providers process data outside India.</p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <ul className="list-disc space-y-1 pl-5">
          {RETENTION.map((r) => (
            <li key={r.what}>
              {r.what}: {r.kept}.
            </li>
          ))}
        </ul>
        <p>
          A daily job deletes the items with a time limit. Deleting your account
          deletes everything else at once.
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>See your data:</strong> download everything we store about
            you from <Link href="/settings">Settings</Link> → Your data.
          </li>
          <li>
            <strong>Correct it:</strong> edit your details and records in the
            app at any time.
          </li>
          <li>
            <strong>Erase it:</strong> delete your account from Settings. This
            removes your data immediately.
          </li>
          <li>
            <strong>Withdraw consent:</strong> deleting your account withdraws
            it. Withdrawing does not affect what was done before.
          </li>
          <li>
            <strong>Nominate someone</strong> to exercise these rights if you
            die or become unable to, and <strong>raise a grievance</strong>,
            through the contact below.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Consent">
        <p>
          We ask for your consent when you create an account, and again whenever
          this notice changes in a way that affects you. We record which version
          you accepted and when.
        </p>
      </LegalSection>

      <LegalSection title="Security and breaches">
        <p>
          Data travels over HTTPS. Passwords are hashed, two-step secrets are
          encrypted, and error reports have personal data removed. If a personal
          data breach affects you, we will tell you and the Data Protection
          Board of India, as the DPDP Act requires.
        </p>
      </LegalSection>

      <LegalSection title="Age">
        <p>FinVerse is for people aged 18 and over.</p>
      </LegalSection>

      <LegalSection title="Contact and grievances">
        <GrievanceContact />
        <p>
          How a complaint is handled, and how long each step takes, is set out
          on the <Link href={LEGAL_LINKS.grievance}>grievances page</Link>.
        </p>
        <p>
          If you are not satisfied with our answer, you may complain to the Data
          Protection Board of India.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
