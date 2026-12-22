import type { Metadata } from "next";
import Link from "next/link";
import {
  GrievanceContact,
  LegalPage,
  LegalSection,
} from "../../../components/legal-page";
import { LEGAL_LINKS } from "../../../lib/legal";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The terms for using FinVerse.",
};

/** Week 3 (20 Dec 2026): terms of use, a draft for legal review. */
export default function TermsPage() {
  return (
    <LegalPage eyebrow="FinVerse / Legal" title="Terms of use">
      <LegalSection title="What FinVerse is">
        <p>
          FinVerse is a personal finance tracker and stock research tool built
          as a student project. It is not a bank, a broker, a payment wallet
          licensed by the RBI, or a SEBI-registered investment adviser. Nothing
          in FinVerse is an offer or a recommendation to buy or sell any
          security.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <ul className="list-disc space-y-1 pl-5">
          <li>You must be 18 or older to create an account.</li>
          <li>
            Keep your password private. Turn on two-step sign-in in Settings for
            extra protection.
          </li>
          <li>
            The figures you enter are yours. FinVerse can only be as accurate as
            what you enter.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Market data and AI">
        <p>
          Market prices are delayed and may be wrong or out of date; check with
          your broker before acting. FinVerse AI explains your own data and
          public information. It can make mistakes, and it does not give
          investment advice. See the{" "}
          <Link href={LEGAL_LINKS.ai}>AI disclaimer</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Payments">
        <p>
          Payments are processed by Cashfree under its own terms. While FinVerse
          is in testing, payments may run in Cashfree&apos;s test mode, where no
          real money moves; the app labels this. What can be refunded, and how,
          is set out in the{" "}
          <Link href={LEGAL_LINKS.refunds}>refund and cancellation policy</Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="Fair use">
        <p>
          Do not try to break, overload or get around FinVerse&apos;s security,
          access other people&apos;s data, or use it for anything unlawful. We
          may suspend accounts that do.
        </p>
      </LegalSection>

      <LegalSection title="No guarantee">
        <p>
          FinVerse is provided as it is, while it is still being built. We work
          to keep it available and correct, but we cannot promise it will be
          uninterrupted or free of errors, and you use it at your own risk.
        </p>
      </LegalSection>

      <LegalSection title="Your data">
        <p>
          How we handle personal data is described in the{" "}
          <Link href={LEGAL_LINKS.privacy}>privacy notice</Link>. You can
          download or delete your data at any time from Settings.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          When these terms change in a way that affects you, we will ask you to
          accept the new version before you continue.
        </p>
        <GrievanceContact />
      </LegalSection>
    </LegalPage>
  );
}
