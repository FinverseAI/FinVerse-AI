import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "../../../components/legal-page";
import { LEGAL_LINKS } from "../../../lib/legal";

export const metadata: Metadata = {
  title: "AI disclaimer",
  description:
    "FinVerse AI gives information, not investment advice. How it works and its limits.",
};

/** Week 3 (20 Dec 2026): what FinVerse AI does and does not do. */
export default function AiDisclaimerPage() {
  return (
    <LegalPage eyebrow="FinVerse / Legal" title="AI disclaimer">
      <LegalSection title="Information, not investment advice">
        <p>
          FinVerse AI and the FinVerse companion explain your own numbers and
          public market information. They do not tell you what to buy, sell or
          hold, and they do not predict prices. FinVerse is not a
          SEBI-registered investment adviser. For a personal recommendation,
          speak to a SEBI-registered investment adviser.
        </p>
      </LegalSection>

      <LegalSection title="How the boundary is enforced">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Questions asking for a buy, sell or hold decision, a price
            prediction or a stock tip get a fixed refusal, before any AI model
            sees them.
          </li>
          <li>
            Every AI answer is checked before you see it. An answer that gives
            investment advice, or a number that does not match your records, is
            rejected and replaced by a summary built directly from your data.
          </li>
          <li>
            These checks are tested automatically on every change, against a set
            of adversarial questions in English and Hinglish.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Which models, and what they receive">
        <p>
          Answers come from large language models (Qwen, DeepSeek and NVIDIA
          Nemotron) reached through OpenRouter. They receive the figures,
          categories and words needed to answer your question. They never
          receive your name or email address. See the{" "}
          <Link href={LEGAL_LINKS.privacy}>privacy notice</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Limits">
        <p>
          AI can be wrong. Numbers are checked against your records, but the
          wording around them may still be incomplete or unclear. Use FinVerse
          AI to understand your money, and make important decisions with care.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
