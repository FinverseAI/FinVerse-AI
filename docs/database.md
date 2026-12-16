# FinVerse AI — Database design

> Generated from `apps/backend/prisma/schema.prisma` by `scripts/gen-db-docs.py`. Do not edit by hand: change the schema and re-run the script.

The database is PostgreSQL (Neon) with the pgvector extension. It has **39 tables**, **5 enums** and **37 foreign-key relationships**. Every table that holds a person's data links back to `User`, either directly through a `user_id` (or `userId`) column or through its parent row (a `Payment` through its `PaymentOrder`). 35 of the 37 relationships use `onDelete: Cascade` and 2 use `SetNull`, so deleting an account removes that person's data with it. Market tables (quotes, history, news) are shared caches and belong to no user.

Key ideas in the design:

- **Money is stored in paise as integers** (`amount_minor`) in the payment and wallet tables, so no rounding error can creep in. User-entered amounts use `Decimal(12,2)`.
- **The wallet balance is never stored.** It is always the sum of the signed rows in `wallet_ledger`, so it can't drift from its history.
- **Writes are idempotent.** `IdempotencyKey`, `AppSyncIdempotencyKey` and unique keys such as `Payment.cf_payment_id` stop a retried request or webhook from applying twice.
- **Phone sync uses tombstones.** A transaction deleted on the phone keeps its row with `deleted_at` set, so the delete can sync; the web hides those rows.

Diagrams show key columns only (PK primary key, FK foreign key, UK unique). Full columns follow in the table reference.

## Accounts, sign-in and profile

```mermaid
erDiagram
    User {
        String id PK
        String email UK
    }
    Session {
        String id PK
        String userId FK
    }
    Account {
        String id PK
        String userId FK
    }
    Verification {
        String id PK
    }
    UserFinancialProfile {
        String user_id PK,FK
    }
    OnboardingProgress {
        String user_id PK,FK
    }
    ReadinessScoreHistory {
        String id PK
        String user_id FK
    }
    Device {
        String device_id PK
        String owner_user_id FK
    }
    AppSyncIdempotencyKey {
        String id PK
        String device_id FK
    }
    User ||--o{ Session : "user"
    User ||--o{ Account : "user"
    User ||--o{ UserFinancialProfile : "user"
    User ||--o{ OnboardingProgress : "user"
    User ||--o{ ReadinessScoreHistory : "user"
    User |o--o{ Device : "owner"
    Device ||--o{ AppSyncIdempotencyKey : "device"
```

## Personal finance

```mermaid
erDiagram
    User {
        String id PK
        String email UK
    }
    UserGoal {
        String id PK
        String user_id FK
    }
    UserGoalContribution {
        String id PK
        String goal_id FK
        String user_id FK
        String payment_id FK
    }
    GoalMilestoneEvent {
        String id PK
        String goal_id FK
    }
    UserBill {
        String id PK
        String user_id FK
        String parent_bill_id FK
    }
    UserBillPayment {
        String id PK
        String bill_id FK
        String user_id FK
    }
    UserTransaction {
        String id PK
        String user_id FK
        String bill_payment_id FK,UK
    }
    CategorisationRule {
        String id PK
        String user_id FK
    }
    MonthlyPlanAllocation {
        String id PK
        String user_id FK
    }
    User ||--o{ UserGoal : "user"
    UserGoal ||--o{ UserGoalContribution : "goal"
    User ||--o{ UserGoalContribution : "user"
    UserGoal ||--o{ GoalMilestoneEvent : "goal"
    User ||--o{ UserBill : "user"
    UserBill |o--o{ UserBill : "parent"
    UserBill ||--o{ UserBillPayment : "bill"
    User ||--o{ UserBillPayment : "user"
    User ||--o{ UserTransaction : "user"
    UserBillPayment |o--o| UserTransaction : "payment"
    User ||--o{ CategorisationRule : "user"
    User ||--o{ MonthlyPlanAllocation : "user"
```

## Payments and wallet

```mermaid
erDiagram
    User {
        String id PK
        String email UK
    }
    IdempotencyKey {
        String id PK
        String user_id FK
    }
    PaymentOrder {
        String id PK
        String user_id FK
        String order_id UK
    }
    Payment {
        String id PK
        String payment_order_id FK
        String cf_payment_id UK
    }
    WalletLedger {
        String id PK
        String user_id FK
    }
    Subscription {
        String id PK
        String user_id FK
        String subscription_id UK
    }
    SubscriptionPayment {
        String id PK
        String subscription_id FK
        String cf_payment_id UK
    }
    Refund {
        String id PK
        String user_id FK
        String payment_id FK
        String refund_id UK
    }
    Payout {
        String id PK
        String user_id FK
        String transfer_id UK
    }
    User ||--o{ IdempotencyKey : "user"
    User ||--o{ PaymentOrder : "user"
    PaymentOrder ||--o{ Payment : "order"
    User ||--o{ WalletLedger : "user"
    User ||--o{ Subscription : "user"
    Subscription ||--o{ SubscriptionPayment : "subscription"
    User ||--o{ Refund : "user"
    Payment ||--o{ Refund : "payment"
    User ||--o{ Payout : "user"
```

## Market data, portfolio and AI

```mermaid
erDiagram
    User {
        String id PK
        String email UK
    }
    UserHolding {
        String id PK
        String user_id FK
    }
    WatchlistItem {
        String id PK
        String user_id FK
    }
    MarketQuote {
        String symbol PK
    }
    MarketHistory {
        String id PK
    }
    MarketFinancials {
        String symbol PK
    }
    MarketValuation {
        String symbol PK
    }
    MarketNewsHub {
        String id PK
    }
    MarketMood {
        String id PK
    }
    RagDocument {
        String id PK
        String user_id FK
    }
    GuardrailCheck {
        String id PK
        String user_id FK
    }
    User ||--o{ UserHolding : "user"
    User ||--o{ WatchlistItem : "user"
    User |o--o{ RagDocument : "user"
    User ||--o{ GuardrailCheck : "user"
```

## AI companion

```mermaid
erDiagram
    User {
        String id PK
        String email UK
    }
    CompanionRun {
        String id PK
        String user_id FK
    }
    CompanionUpdate {
        String id PK
        String user_id FK
    }
    CompanionMessage {
        String id PK
        String user_id FK
    }
    CompanionMemory {
        String id PK
        String user_id FK
    }
    User ||--o{ CompanionRun : "user"
    User ||--o{ CompanionUpdate : "user"
    User ||--o{ CompanionMessage : "user"
    User ||--o{ CompanionMemory : "user"
```

## Table reference

### User (`User`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `name` | String | yes |  |
| `email` | String | no | UK |
| `password` | String | yes |  |
| `emailVerified` | Boolean | no |  |
| `createdAt` | DateTime | no |  |
| `updatedAt` | DateTime | no |  |
| `image` | String | yes |  |

### Session (`session`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `expiresAt` | DateTime | no |  |
| `token` | String | no |  |
| `createdAt` | DateTime | no |  |
| `updatedAt` | DateTime | no |  |
| `ipAddress` | String | yes |  |
| `userAgent` | String | yes |  |
| `userId` | String | no | FK |

Constraints: `userId` → `User` (on delete Cascade); unique (token); index (userId).

### Account (`account`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `accountId` | String | no |  |
| `providerId` | String | no |  |
| `userId` | String | no | FK |
| `accessToken` | String | yes |  |
| `refreshToken` | String | yes |  |
| `idToken` | String | yes |  |
| `accessTokenExpiresAt` | DateTime | yes |  |
| `refreshTokenExpiresAt` | DateTime | yes |  |
| `scope` | String | yes |  |
| `password` | String | yes |  |
| `createdAt` | DateTime | no |  |
| `updatedAt` | DateTime | no |  |

Constraints: `userId` → `User` (on delete Cascade); index (userId).

### Verification (`verification`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `identifier` | String | no |  |
| `value` | String | no |  |
| `expiresAt` | DateTime | no |  |
| `createdAt` | DateTime | no |  |
| `updatedAt` | DateTime | no |  |

Constraints: index (identifier).

### UserFinancialProfile (`user_financial_profile`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `user_id` | String | no | PK, FK |
| `employment_type` | EmploymentType | yes |  |
| `monthly_income` | Decimal | no |  |
| `other_monthly_income` | Decimal | yes |  |
| `fixed_expenses` | Decimal | no |  |
| `variable_expenses` | Decimal | no |  |
| `existing_debt_total` | Decimal | yes |  |
| `current_savings` | Decimal | yes |  |
| `monthly_savings_target` | Decimal | no |  |
| `investment_experience` | InvestmentExperience | yes |  |
| `risk_tolerance` | RiskTolerance | yes |  |
| `already_investing` | Boolean | no |  |
| `invested_amount` | Decimal | yes |  |
| `emergency_fund_months` | EmergencyFundMonths | yes |  |
| `onboarding_completed` | Boolean | no |  |
| `payday` | Int | yes |  |
| `budget_split` | Json | yes |  |
| `preferences` | Json | yes |  |
| `bank_name` | String | yes |  |
| `account_number` | String | yes |  |
| `masked_account_number` | String | yes |  |
| `ifsc` | String | yes |  |
| `upi_id` | String | yes |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade).

### OnboardingProgress (`onboarding_progress`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `user_id` | String | no | PK, FK |
| `step` | Int | no |  |
| `data` | Json | yes |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade).

### ReadinessScoreHistory (`readiness_score_history`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `month` | String | no |  |
| `score` | Int | no |  |
| `factors` | Json | yes |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, month); index (user_id, month).

### Device (`devices`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `device_id` | String | no | PK |
| `secret_hash` | String | no |  |
| `owner_user_id` | String | yes | FK |
| `device_name` | String | yes |  |
| `app_version` | String | yes |  |
| `platform` | String | yes |  |
| `revision` | Int | no |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `owner_user_id` → `User` (on delete SetNull); index (owner_user_id).

### AppSyncIdempotencyKey (`app_sync_idempotency_keys`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `device_id` | String | no | FK |
| `key` | String | no |  |
| `endpoint` | String | no |  |
| `response` | Json | no |  |
| `status` | Int | no |  |
| `created_at` | DateTime | no |  |

Constraints: `device_id` → `Device` (on delete Cascade); unique (device_id, key); index (device_id, created_at).

### UserGoal (`user_goals`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `name` | String | no |  |
| `target_amount` | Decimal | no |  |
| `target_date` | DateTime | no |  |
| `start_date` | DateTime | yes |  |
| `priority` | GoalPriority | no |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id).

### UserGoalContribution (`user_goal_contributions`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `goal_id` | String | no | FK |
| `user_id` | String | no | FK |
| `amount` | Decimal | no |  |
| `date` | DateTime | no |  |
| `note` | String | yes |  |
| `created_at` | DateTime | no |  |
| `payment_id` | String | yes | FK |

Constraints: `goal_id` → `UserGoal` (on delete Cascade); `user_id` → `User` (on delete Cascade); `payment_id` → `Payment` (on delete SetNull); index (goal_id); index (user_id); index (payment_id).

### GoalMilestoneEvent (`goal_milestone_events`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `goal_id` | String | no | FK |
| `milestone` | Int | no |  |
| `crossed_at` | DateTime | no |  |

Constraints: `goal_id` → `UserGoal` (on delete Cascade); unique (goal_id, milestone); index (goal_id).

### UserBill (`user_bills`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `name` | String | no |  |
| `amount` | Decimal | no |  |
| `due_date` | DateTime | no |  |
| `auto_pay` | Boolean | no |  |
| `recurrence` | String | yes |  |
| `category` | String | yes |  |
| `parent_bill_id` | String | yes | FK |
| `created_at` | DateTime | no |  |
| `payment_status` | String | no |  |
| `funded_at` | DateTime | yes |  |

Constraints: `user_id` → `User` (on delete Cascade); `parent_bill_id` → `UserBill` (on delete Cascade); index (user_id, due_date); index (user_id, category); index (parent_bill_id).

### UserBillPayment (`user_bill_payments`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `bill_id` | String | no | FK |
| `user_id` | String | no | FK |
| `amount` | Decimal | no |  |
| `paid_date` | DateTime | no |  |
| `created_at` | DateTime | no |  |
| `payment_order_id` | String | yes |  |

Constraints: `bill_id` → `UserBill` (on delete Cascade); `user_id` → `User` (on delete Cascade); index (bill_id); index (user_id).

### UserTransaction (`user_transactions`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `name` | String | no |  |
| `category` | String | no |  |
| `amount` | Decimal | no |  |
| `date` | DateTime | no |  |
| `created_at` | DateTime | no |  |
| `client_id` | String | yes |  |
| `deleted_at` | DateTime | yes |  |
| `updated_at` | DateTime | no |  |
| `bill_payment_id` | String | yes | FK, UK |
| `payment_id` | String | yes |  |

Constraints: `user_id` → `User` (on delete Cascade); `bill_payment_id` → `UserBillPayment` (on delete Cascade); unique (user_id, client_id); index (user_id, date).

### CategorisationRule (`categorisation_rules`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `merchant_pattern` | String | no |  |
| `category` | String | no |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, merchant_pattern); index (user_id).

### MonthlyPlanAllocation (`monthly_plan_allocations`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `month` | String | no |  |
| `key` | String | no |  |
| `label` | String | no |  |
| `amount` | Decimal | no |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, month, key); index (user_id, month).

### IdempotencyKey (`idempotency_keys`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `key` | String | no |  |
| `endpoint` | String | no |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, key); index (user_id, created_at).

### PaymentOrder (`payment_orders`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `order_id` | String | no | UK |
| `cf_order_id` | String | yes |  |
| `amount_minor` | Int | no |  |
| `currency` | String | no |  |
| `purpose` | String | no |  |
| `reference_id` | String | yes |  |
| `status` | String | no |  |
| `payment_session_id` | String | yes |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id, created_at).

### Payment (`payments`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `payment_order_id` | String | no | FK |
| `cf_payment_id` | String | no | UK |
| `amount_minor` | Int | no |  |
| `currency` | String | no |  |
| `status` | String | no |  |
| `method` | String | yes |  |
| `event_type` | String | yes |  |
| `raw_payload` | Json | yes |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `payment_order_id` → `PaymentOrder` (on delete Cascade); index (payment_order_id, created_at).

### WalletLedger (`wallet_ledger`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `kind` | String | no |  |
| `amount_minor` | Int | no |  |
| `currency` | String | no |  |
| `payment_id` | String | yes |  |
| `goal_id` | String | yes |  |
| `bill_id` | String | yes |  |
| `note` | String | yes |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id, created_at).

### Subscription (`subscriptions`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `subscription_id` | String | no | UK |
| `cf_subscription_id` | String | yes |  |
| `plan_id` | String | no |  |
| `plan_amount_minor` | Int | yes |  |
| `status` | String | no |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |
| `cancelled_at` | DateTime | yes |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id, created_at).

### SubscriptionPayment (`subscription_payments`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `subscription_id` | String | no | FK |
| `cf_payment_id` | String | yes | UK |
| `amount_minor` | Int | yes |  |
| `currency` | String | no |  |
| `status` | String | no |  |
| `charged_at` | DateTime | yes |  |
| `created_at` | DateTime | no |  |

Constraints: `subscription_id` → `Subscription` (on delete Cascade); index (subscription_id, created_at).

### Refund (`refunds`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `payment_id` | String | no | FK |
| `refund_id` | String | no | UK |
| `cf_refund_id` | String | yes |  |
| `amount_minor` | Int | no |  |
| `currency` | String | no |  |
| `status` | String | no |  |
| `reason` | String | yes |  |
| `reversal_applied` | Boolean | no |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); `payment_id` → `Payment` (on delete Cascade); index (user_id, created_at); index (payment_id).

### Payout (`payouts`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `transfer_id` | String | no | UK |
| `cf_reference_id` | String | yes |  |
| `amount_minor` | Int | no |  |
| `currency` | String | no |  |
| `mode` | String | no |  |
| `bene_name` | String | no |  |
| `bene_vpa` | String | yes |  |
| `bene_account` | String | yes |  |
| `bene_ifsc` | String | yes |  |
| `status` | String | no |  |
| `utr` | String | yes |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id, created_at).

### UserHolding (`user_holdings`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `symbol` | String | no |  |
| `name` | String | yes |  |
| `sector` | String | yes |  |
| `quantity` | Decimal | no |  |
| `buy_price` | Decimal | no |  |
| `buy_date` | DateTime | no |  |
| `currency` | String | no |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, symbol).

### WatchlistItem (`watchlist_items`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `symbol` | String | no |  |
| `name` | String | yes |  |
| `note` | String | yes |  |
| `alert_direction` | String | yes |  |
| `alert_price` | Decimal | yes |  |
| `alert_fired_at` | DateTime | yes |  |
| `alert_currency` | String | yes |  |
| `group_name` | String | yes |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, symbol).

### MarketQuote (`market_quotes`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `symbol` | String | no | PK |
| `name` | String | yes |  |
| `price` | Decimal | no |  |
| `previous_close` | Decimal | yes |  |
| `currency` | String | no |  |
| `sector` | String | yes |  |
| `volume` | BigInt | yes |  |
| `marketCap` | BigInt | yes |  |
| `fetched_at` | DateTime | no |  |

### MarketHistory (`market_history`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `symbol` | String | no |  |
| `date` | DateTime | no |  |
| `open` | Decimal | no |  |
| `high` | Decimal | no |  |
| `low` | Decimal | no |  |
| `close` | Decimal | no |  |
| `volume` | BigInt | yes |  |
| `fetched_at` | DateTime | no |  |

Constraints: unique (symbol, date).

### MarketFinancials (`market_financials`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `symbol` | String | no | PK |
| `data` | Json | no |  |
| `fetched_at` | DateTime | no |  |

### MarketValuation (`market_valuation`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `symbol` | String | no | PK |
| `data` | Json | no |  |
| `fetched_at` | DateTime | no |  |

### MarketNewsHub (`market_news_hub`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `data` | Json | no |  |
| `fetched_at` | DateTime | no |  |

### MarketMood (`market_mood`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `data` | Json | no |  |
| `fetched_at` | DateTime | no |  |

### RagDocument (`rag_documents`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `source_type` | String | no |  |
| `source_id` | String | no |  |
| `user_id` | String | yes | FK |
| `symbol` | String | yes |  |
| `title` | String | yes |  |
| `content` | String | no |  |
| `embedding` | Unsupported("vector(768)") | no |  |
| `published_at` | DateTime | yes |  |
| `url` | String | yes |  |
| `metadata` | Json | yes |  |
| `created_at` | DateTime | no |  |
| `updated_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (source_type, source_id); index (user_id); index (symbol); index (source_type, published_at).

### GuardrailCheck (`guardrail_checks`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `request_id` | String | no |  |
| `user_id` | String | no | FK |
| `feature` | String | no |  |
| `attempt` | Int | no |  |
| `claim_text` | String | no |  |
| `source_tool` | String | no |  |
| `check_type` | String | no |  |
| `expected` | String | yes |  |
| `actual` | String | yes |  |
| `verdict` | String | no |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id); index (feature); index (request_id).

### CompanionRun (`companion_runs`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `day` | DateTime | no |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, day).

### CompanionUpdate (`companion_updates`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `kind` | String | no |  |
| `dedupe_key` | String | no |  |
| `title` | String | no |  |
| `body` | String | no |  |
| `link` | String | yes |  |
| `facts` | Json | no |  |
| `source` | String | no |  |
| `model` | String | yes |  |
| `created_at` | DateTime | no |  |
| `read_at` | DateTime | yes |  |
| `dismissed_at` | DateTime | yes |  |

Constraints: `user_id` → `User` (on delete Cascade); unique (user_id, dedupe_key); index (user_id, created_at).

### CompanionMessage (`companion_messages`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `role` | String | no |  |
| `content` | String | no |  |
| `source` | String | yes |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id, created_at).

### CompanionMemory (`companion_memories`)

| Column | Type | Null | Key |
| --- | --- | --- | --- |
| `id` | String | no | PK |
| `user_id` | String | no | FK |
| `fact` | String | no |  |
| `created_at` | DateTime | no |  |

Constraints: `user_id` → `User` (on delete Cascade); index (user_id).

## Enums

- **EmploymentType**: `salaried`, `self_employed @map("self-employed")`, `student`, `other`
- **InvestmentExperience**: `none`, `beginner`, `intermediate`, `advanced`
- **RiskTolerance**: `low`, `medium`, `high`
- **GoalPriority**: `low`, `medium`, `high`
- **EmergencyFundMonths**: `zero         @map("0")`, `one_to_three @map("1-3")`, `three_to_six @map("3-6")`, `six_plus     @map("6+")`
