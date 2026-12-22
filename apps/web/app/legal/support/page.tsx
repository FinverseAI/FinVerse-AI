import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalPage,
  LegalSection,
  SupportContact,
} from "../../../components/legal-page";
import { LEGAL_LINKS } from "../../../lib/legal";

export const metadata: Metadata = {
  title: "Help and support",
  description: "How to get help with FinVerse, your account or a payment.",
};

/** Draft help and support page (22 Dec 2026). No contact is invented here. */
export default function SupportPage() {
  return (
    <LegalPage eyebrow="FinVerse / Legal" title="Help and support">
      <LegalSection title="Getting help">
        <p>
          Signed in, open the account menu and choose{" "}
          <strong>Send feedback</strong>. Say what happened, on which page, and
          for a payment the date and amount. Never include a password, OTP, card
          number or bank details; FinVerse will never ask for them.
        </p>
        <SupportContact />
      </LegalSection>

      <LegalSection title="Help yourself first">
        <ul>
          <li>
            <strong>Forgot your password:</strong> use &quot;Forgot
            password&quot; on the sign-in page.
          </li>
          <li>
            <strong>A sign-in you do not recognise:</strong> check Settings,
            then Recent account activity. Change your password and turn on
            two-factor authentication.
          </li>
          <li>
            <strong>Payments and refunds:</strong> see Settings, then Billing,
            and the{" "}
            <Link href={LEGAL_LINKS.refunds}>
              refund and cancellation policy
            </Link>
            .
          </li>
          <li>
            <strong>Your data:</strong> download it or delete your account in
            Settings. The <Link href={LEGAL_LINKS.privacy}>privacy notice</Link>{" "}
            explains what is kept and for how long.
          </li>
          <li>
            <strong>An AI answer looks wrong:</strong> AI answers are
            information, not advice; see the{" "}
            <Link href={LEGAL_LINKS.ai}>AI disclaimer</Link>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Complaints">
        <p>
          If help did not solve your problem, you can make a formal complaint.
          The <Link href={LEGAL_LINKS.grievance}>grievance process</Link> says
          who handles it and how long each step takes.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
