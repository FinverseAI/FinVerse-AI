# FinVerse AI: compliance map (learning document)

_Written 22 Dec 2026 as part of the university project. This is a study of
which Indian laws and rules a personal-finance app like FinVerse would meet if
it were offered to the public, what the code already does about each, and what
would still be needed. **It is not legal advice.** Every item marked
**verify** must be checked against the official source by a qualified lawyer
or chartered accountant before anyone relies on it, because rules and dates
change._

How to read each row:

- **Source**: the official text to read (not a blog summary).
- **What FinVerse does now**: only things that exist in this repository.
- **Gap**: what a real public launch would still need.
- **Who**: who can close the gap (code, team, lawyer, CA, regulator).

---

## 1. Money: wallet, payments and payouts

### 1.1 RBI rules on prepaid payment instruments (PPIs)

- **Source**: RBI, _Master Directions on Prepaid Payment Instruments_
  (DPSS.CO.PD.No.S-479/02.14.006/2021-22, 27 Aug 2021, as amended), rbi.org.in.
  **verify** the current amended version.
- **Why it matters**: a stored balance that a user can spend at more than one
  place, or withdraw back to a bank, is generally a PPI that needs RBI
  authorisation under the Payment and Settlement Systems Act, 2007. Only
  "closed system" instruments (usable only for the issuer's own goods and
  services, no withdrawal) are outside authorisation.
- **What FinVerse does now**: the FinVerse wallet takes top-ups through
  Cashfree, funds goals and bills, and can pay out to a bank account through
  Cashfree Payouts. Every movement is in an append-only ledger; balances are
  checked against the ledger daily (reconciliation, week 8) and by property
  tests (week 9).
- **Gap**: with payouts, the wallet is very likely **not** a closed-system PPI.
  Offering it to the public would need either RBI authorisation (not realistic
  for a student project) or a redesign: for example, partnering with an
  authorised PPI issuer or bank, or removing stored balances and payouts so
  money goes straight from the user's bank to the gateway. **verify** with a
  lawyer.
- **Who**: lawyer, team; code change once a design is chosen.

### 1.2 Payment aggregator and gateway

- **Source**: RBI, _Guidelines on Regulation of Payment Aggregators and Payment
  Gateways_ (17 Mar 2020) and later directions. **verify** current version.
- **What FinVerse does now**: FinVerse does not hold card or UPI details.
  Cashfree, an RBI-authorised payment aggregator, collects payments and makes
  refunds. Webhooks are signature-checked; a sweeper re-checks stuck orders.
- **Gap**: a live Cashfree merchant account must belong to a registered
  business (see section 6), and Cashfree's own terms (refund handling,
  chargebacks, KYC) apply.
- **Who**: team, Cashfree.

### 1.3 Refunds and cancellations

- **Source**: Consumer Protection Act, 2019 and Consumer Protection
  (E-Commerce) Rules, 2020 (consumeraffairs.nic.in), if FinVerse sells Pro or
  other services online. **verify** applicability.
- **What FinVerse does now**: the draft
  [refund and cancellation policy](../apps/web/app/legal/refunds/page.tsx)
  describes exactly what the code does: only successful payments are
  refundable, partial refunds are capped at the payment, a top-up is refundable
  only while unspent, and Pro can be cancelled in Settings.
- **Gap**: legal review; decide whether a Pro charge can be refunded within a
  set period; publish seller details (legal name, address, contact) as the
  e-commerce rules require.
- **Who**: lawyer, team.

---

## 2. Investment information and AI answers

### 2.1 SEBI investment advisers and research analysts

- **Source**: SEBI (Investment Advisers) Regulations, 2013 and SEBI (Research
  Analysts) Regulations, 2014, both as amended (sebi.gov.in). **verify**
  current amendments.
- **Why it matters**: giving personalised advice on buying or selling
  securities for a fee, or publishing research or recommendations on specific
  securities, generally needs SEBI registration.
- **What FinVerse does now**: the AI refuses personalised buy/sell and
  allocation questions (`isAdviceRequest`, tested in the browser journey);
  every AI number passes the guardrail; the
  [AI disclaimer](../apps/web/app/legal/ai-disclaimer/page.tsx) and the terms
  say FinVerse is not a SEBI-registered adviser; market data is labelled when
  it is demo data.
- **Gap**: a lawyer should review whether features such as the Market Mood
  Index, stock explanations and readiness scores stay "general information".
  Any paid feature touching securities needs extra care.
- **Who**: lawyer; code if features must change.

---

## 3. Personal data

### 3.1 Digital Personal Data Protection Act, 2023 and Rules

- **Source**: the DPDP Act, 2023 (meity.gov.in) and the Digital Personal Data
  Protection Rules. My understanding is that the Rules were notified in
  November 2025 with obligations phased in over about 18 months. **verify**
  dates and which obligations are already in force.
- **What FinVerse does now**:
  - Consent: sign-up requires 18+ and agreeing to the terms and privacy notice;
    consent records are stored with the policy version (week 3).
  - Notice: [privacy notice](../apps/web/app/legal/privacy/page.tsx) lists the
    data, purposes, processors (`PROCESSORS`) and retention (`RETENTION`).
  - Rights: export all data, delete the account, edit or delete companion
    memory, all in Settings.
  - Retention: a maintenance job deletes old logs (needs the Render cron job).
  - Security: 2FA, lockout, CSP, activity log (week 7), secret and dependency
    scans in CI.
- **Gap**: name a grievance officer (and, if FinVerse becomes a significant
  data fiduciary, a data protection officer); legal review of the notice;
  breach response plan that notifies the Data Protection Board and users as
  the Rules require; check rules for any user under 18 (sign-up already
  refuses them).
- **Who**: team, lawyer.

### 3.2 Information Technology Act, 2000 and reasonable security practices

- **Source**: IT Act, 2000, s. 43A and the IT (Reasonable Security Practices
  and Procedures and Sensitive Personal Data or Information) Rules, 2011.
  **verify** how these interact with the DPDP Act once it is fully in force.
- **What FinVerse does now**: see 3.1; the runbook documents incident steps.
- **Gap**: an independent security audit (for example by a CERT-In empanelled
  auditor) before handling real users' money or data.
- **Who**: team, auditor.

---

## 4. Platform duties

### 4.1 Grievance redressal (IT Rules, 2021)

- **Source**: Information Technology (Intermediary Guidelines and Digital Media
  Ethics Code) Rules, 2021, rule 3(2). **verify** whether FinVerse counts as an
  intermediary and the current timelines.
- **What FinVerse does now**: the draft
  [grievances page](../apps/web/app/legal/grievance/page.tsx) states
  acknowledgement within 24 hours and resolution within 15 days, and how to
  escalate. `GRIEVANCE` in `apps/web/lib/legal.ts` is still empty, so every
  page honestly says "to be named".
- **Gap**: a named grievance officer with a working email; a process that
  actually meets the timelines; records of complaints.
- **Who**: team.

### 4.2 CERT-In cyber incident reporting

- **Source**: CERT-In Directions under s. 70B(6) of the IT Act, 28 Apr 2022
  (cert-in.org.in): report specified incidents within 6 hours, keep logs for
  180 days in India, synchronise clocks with NTP. **verify** current FAQs.
- **What FinVerse does now**: structured logs with request IDs; Sentry error
  tracking (when `SENTRY_DSN` is set).
- **Gap**: log retention of 180 days (Render keeps logs for a limited time;
  a log store would be needed), confirmation that server clocks are
  NTP-synchronised, an incident contact, and a reporting procedure in the
  runbook.
- **Who**: team; code for log shipping.

---

## 5. Accessibility

- **Source**: Rights of Persons with Disabilities Act, 2016, s. 46, and the
  Indian accessibility standard for ICT (IS 17802), which follows WCAG.
  **verify** which apply to a private app.
- **What FinVerse does now**: WCAG 2.1 AA checks (axe) on public and app pages
  in CI, reflow at 320 px, chart data tables, reduced motion.
- **Gap**: a manual screen-reader pass (NVDA) by a person.
- **Who**: team.

---

## 6. Running it as an organisation

These are not code questions, but every item above depends on them.

| Topic | What is needed | Source to read | Who |
| --- | --- | --- | --- |
| Legal entity | A registered company or LLP to own the app, sign the Cashfree contract and be accountable | Companies Act, 2013; LLP Act, 2008 (mca.gov.in) | Founders, CA |
| GST | Registration once turnover passes the threshold (for services, ₹20 lakh in most states; ₹10 lakh in special category states) | CGST Act, 2017, s. 22 (gst.gov.in) **verify** | CA |
| Income tax and accounts | Business bank account, bookkeeping, audit where required | Income-tax Act (incometax.gov.in) **verify** | CA |
| App stores | Google Play and Apple policies for financial apps (licence proof, disclosures, account deletion in the app) | Play Console policy centre; App Store Review Guidelines **verify** | Team |
| Insurance | Cyber and professional liability cover once real money and data are involved | Insurers | Team |

---

## 7. Summary

| Area | In the code now | Main gap before a public launch |
| --- | --- | --- |
| Wallet and payouts | Ledger, reconciliation, refunds tested | RBI authorisation or redesign |
| Payments | Cashfree, signed webhooks, sweeper | Registered business on the merchant account |
| Refunds | Draft policy matching the code | Legal review, seller details |
| Investment info | Advice refusal, disclaimers, demo labels | Lawyer's review of market features |
| Personal data | Consent, notice, export, delete, retention | Grievance officer, breach plan, review |
| Grievances | Draft process with timelines | Named officer, working process |
| Security | 2FA, CSP, scans, activity log | Independent audit, 180-day logs |
| Accessibility | Automated checks in CI | Manual screen-reader pass |

For a university project, the safest choice is to keep real money in test
mode and say so clearly, until the wallet design and entity questions above
are settled.
