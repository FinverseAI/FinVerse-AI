import type { Metadata } from "next";
import Link from "next/link";
import {
  GrievanceContact,
  LegalPage,
  LegalSection,
} from "../../../components/legal-page";
import { LEGAL_LINKS } from "../../../lib/legal";

export const metadata: Metadata = {
  title: "Grievances",
  description: "How FinVerse handles complaints, and where to escalate them.",
};

/**
 * Draft grievance process (22 Dec 2026). The timelines follow the
 * Information Technology (Intermediary Guidelines and Digital Media
 * Ethics Code) Rules, 2021, rule 3(2); legal review must confirm they
 * apply to FinVerse and are still current before this page is final.
 */
export default function GrievancePage() {
  return (
    <LegalPage eyebrow="FinVerse / Legal" title="Grievances">
      <LegalSection title="Who handles complaints">
        <GrievanceContact />
        <p>
          You can complain about your account, a payment or refund, how your
          personal data is used, an AI answer, or content in FinVerse.
        </p>
      </LegalSection>

      <LegalSection title="How to complain">
        <ol>
          <li>
            Write to the grievance officer, or use Send feedback in the app and
            start with the word &quot;Complaint&quot;.
          </li>
          <li>
            Say what happened, when, and what you would like done. For a
            payment, give the date and amount. Do not send passwords, OTPs or
            card or bank numbers.
          </li>
          <li>
            Use the email address of your FinVerse account, so we can find it
            without asking for more personal details.
          </li>
        </ol>
      </LegalSection>

      <LegalSection title="What happens next">
        <ul>
          <li>We acknowledge your complaint within 24 hours.</li>
          <li>
            We aim to resolve it within 15 days of receiving it, and tell you
            what we decided and why.
          </li>
          <li>
            For a request about your personal data (to see, correct or erase
            it), most actions are already in Settings and take effect at once.
          </li>
        </ul>
        <p>
          These timelines are a draft and will be confirmed in legal review.
        </p>
      </LegalSection>

      <LegalSection title="If you are not satisfied">
        <p>
          For a complaint about your personal data, you may go to the Data
          Protection Board of India after using this process. For a payment
          dispute, you can also contact your bank or Cashfree Payments. For
          other consumer complaints, the National Consumer Helpline and the
          consumer commissions are open to you.
        </p>
        <p>
          See also the <Link href={LEGAL_LINKS.privacy}>privacy notice</Link>{" "}
          and the{" "}
          <Link href={LEGAL_LINKS.refunds}>refund and cancellation policy</Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
