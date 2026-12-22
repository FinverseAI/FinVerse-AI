import type { Metadata } from "next";
import Link from "next/link";
import {
  GrievanceContact,
  LegalPage,
  LegalSection,
} from "../../../components/legal-page";
import { LEGAL_LINKS } from "../../../lib/legal";

export const metadata: Metadata = {
  title: "Refunds and cancellations",
  description:
    "What FinVerse can refund, how to ask for a refund and how to cancel Pro.",
};

/**
 * Draft refund and cancellation policy (22 Dec 2026). Every rule here is
 * what the payments code does today (payments.service.ts,
 * wallet.service.ts, subscriptions.service.ts); change both together.
 * No bank or gateway timelines are promised: those are not ours to set.
 */
export default function RefundsPage() {
  return (
    <LegalPage eyebrow="FinVerse / Legal" title="Refunds and cancellations">
      <LegalSection title="Who handles the money">
        <p>
          Payments in FinVerse are collected and refunded by Cashfree Payments,
          a payment gateway, under its own terms. FinVerse records each payment
          and refund in your account so you can see where your money is. When
          payments run in test mode, the app says so and no real money moves.
        </p>
      </LegalSection>

      <LegalSection title="What can be refunded">
        <ul>
          <li>
            Only a payment that succeeded can be refunded. A failed, expired or
            cancelled checkout took no money, so there is nothing to refund.
          </li>
          <li>
            Demo payments in the guest demo are not real and cannot be
            refunded.
          </li>
          <li>
            A refund can be for the whole payment or part of it. All refunds of
            one payment together can never be more than that payment.
          </li>
          <li>
            <strong>Wallet top-ups:</strong> only the part still unspent in your
            FinVerse wallet can be refunded. Money you already used to fund a
            goal or a bill, or paid out to your bank, has left the wallet.
          </li>
          <li>
            <strong>Goal contributions:</strong> when refunded, the amount is
            taken off that goal&apos;s progress.
          </li>
          <li>
            <strong>Bill funding:</strong> when refunded, the bill goes back to
            unfunded.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="How to ask for a refund">
        <ol>
          <li>Sign in and open Settings, then Billing.</li>
          <li>
            Find the payment in your billing history and choose Refund. Enter
            the amount if you want a partial refund.
          </li>
          <li>Confirm. FinVerse then asks Cashfree to make the refund.</li>
        </ol>
        <p>
          Your wallet, goal or bill changes only once Cashfree confirms the
          refund succeeded. The refund goes back to the payment method you
          used. How long it takes to reach your account depends on Cashfree and
          your bank; FinVerse cannot speed this up. You can see each
          refund&apos;s status in Billing.
        </p>
      </LegalSection>

      <LegalSection title="Cancelling Pro">
        <p>
          You can cancel a Pro subscription from Settings, then Billing. This
          stops future automatic charges through Cashfree. A charge that was
          already taken is not refunded automatically; if you think a charge was
          wrong, ask for help as described below.
        </p>
      </LegalSection>

      <LegalSection title="If something went wrong">
        <p>
          If you were charged but FinVerse does not show the payment, or a
          refund has not arrived, tell us with the date and amount. FinVerse
          can re-check the payment&apos;s status with Cashfree and correct your
          account if a confirmation was missed. See{" "}
          <Link href={LEGAL_LINKS.support}>help and support</Link> and, for a
          formal complaint, the{" "}
          <Link href={LEGAL_LINKS.grievance}>grievance process</Link>.
        </p>
        <GrievanceContact />
      </LegalSection>
    </LegalPage>
  );
}
