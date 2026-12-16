import { verifyAnswer } from '../ai/ai.guardrail';
import {
  MAX_UPDATES_PER_RUN,
  addDays,
  billCandidates,
  briefingCandidate,
  buildCandidates,
  goalCandidates,
  moveCandidates,
  spikeCandidates,
  type Candidate,
  type RuleInput,
} from './companion.rules';

const TODAY = '2026-12-16';

function input(overrides: Partial<RuleInput> = {}): RuleInput {
  return {
    today: TODAY,
    transactions: [],
    bills: [],
    goals: [],
    quotes: [],
    budget: null,
    ...overrides,
  };
}

/** The template must pass the same guardrail a model rewrite faces. */
function templatePasses(candidate: Candidate): boolean {
  return verifyAnswer(
    {
      answer: candidate.body,
      claims: [
        {
          text: `${candidate.title}. ${candidate.body}`,
          source: { tool: 'companionFacts', values: candidate.facts },
        },
      ],
      refused: false,
    },
    {
      requestId: 'r',
      userId: 'u',
      feature: 'companion',
      toolResults: new Map([['companionFacts', [candidate.facts]]]),
      chunks: [],
    },
  ).passed;
}

describe('bills', () => {
  const bill = (dueDate: string, paidTotal = 0) => ({
    id: 'b1',
    name: 'Electricity',
    amount: 2400,
    paidTotal,
    dueDate,
  });

  it('flags an unpaid bill due within 3 days', () => {
    const [c] = billCandidates(input({ bills: [bill('2026-12-18')] }));
    expect(c?.kind).toBe('BILL_DUE');
    expect(c?.body).toBe('₹2,400 for Electricity is due in 2 days.');
    expect(c?.facts).toMatchObject({ amountDue: 2400, daysLeft: 2 });
  });

  it('flags only what is still owed', () => {
    const [c] = billCandidates(input({ bills: [bill('2026-12-16', 400)] }));
    expect(c?.body).toBe('₹2,000 for Electricity is due today.');
  });

  it('flags an overdue bill with its own key', () => {
    const [c] = billCandidates(input({ bills: [bill('2026-12-13')] }));
    expect(c?.title).toBe('Electricity is overdue');
    expect(c?.dedupeKey).toBe('bill:b1:2026-12-13:late');
  });

  it('skips paid, far-off and long-overdue bills', () => {
    expect(
      billCandidates(
        input({
          bills: [
            bill('2026-12-17', 2400),
            bill('2026-12-25'),
            bill('2026-11-30'),
          ],
        }),
      ),
    ).toEqual([]);
  });
});

describe('goals', () => {
  const goal = (saved: number) => ({
    id: 'g1',
    name: 'Laptop',
    target: 60_000,
    saved,
    startDate: '2026-01-01',
    targetDate: '2026-12-31',
  });

  it('marks the highest milestone reached, once per milestone', () => {
    const milestones = goalCandidates(input({ goals: [goal(36_000)] })).filter(
      (c) => c.kind === 'GOAL_MILESTONE',
    );
    expect(milestones).toHaveLength(1);
    expect(milestones[0]?.dedupeKey).toBe('goal:g1:m50');
  });

  it('says how much a month closes the gap when a goal is behind plan', () => {
    const behind = goalCandidates(input({ goals: [goal(6_000)] })).find(
      (c) => c.kind === 'GOAL_BEHIND',
    );
    expect(behind?.facts).toMatchObject({
      progressPercent: 10,
      remaining: 54_000,
      monthsLeft: 1,
      monthlyNeeded: 54_000,
    });
    expect(behind?.dedupeKey).toBe('goal-behind:g1:2026-12');
  });

  it('does not nag a goal that is on track', () => {
    expect(
      goalCandidates(input({ goals: [goal(58_000)] })).some(
        (c) => c.kind === 'GOAL_BEHIND',
      ),
    ).toBe(false);
  });
});

describe('spending spikes', () => {
  const spend = (date: string, amount: number) => ({
    date,
    amount: -amount,
    category: 'Food',
  });

  it('compares month-to-date with the same days of earlier months', () => {
    const [c] = spikeCandidates(
      input({
        transactions: [
          spend('2026-12-10', 5000),
          spend('2026-11-05', 2000),
          spend('2026-11-28', 9000), // after the 16th: not "by now"
          spend('2026-10-12', 2000),
        ],
      }),
    );
    expect(c?.facts).toMatchObject({
      spentSoFar: 5000,
      usualByNow: 2000,
      gap: 3000,
      percentAbove: 150,
    });
  });

  it('needs two months of history before calling anything unusual', () => {
    expect(
      spikeCandidates(
        input({
          transactions: [spend('2026-12-10', 5000), spend('2026-11-05', 1000)],
        }),
      ),
    ).toEqual([]);
  });

  it('ignores small gaps even when the ratio is high', () => {
    expect(
      spikeCandidates(
        input({
          transactions: [
            spend('2026-12-10', 900),
            spend('2026-11-05', 300),
            spend('2026-10-05', 300),
          ],
        }),
      ),
    ).toEqual([]);
  });
});

describe('market moves', () => {
  const quote = (price: number, ageHours = 2) => ({
    symbol: 'TCS.NS',
    name: 'Tata Consultancy Services',
    price,
    previousClose: 4000,
    ageHours,
    held: true,
  });

  it('reports a fresh move of 3% or more', () => {
    const [c] = moveCandidates(input({ quotes: [quote(3840)] }));
    expect(c?.title).toBe('Tata Consultancy Services is down 4%');
    expect(c?.facts).toMatchObject({ changePercent: -4, held: true });
  });

  it('skips stale quotes and small moves', () => {
    expect(
      moveCandidates(input({ quotes: [quote(3840, 48), quote(4080)] })),
    ).toEqual([]);
  });
});

describe('daily briefing', () => {
  it('is skipped for an account with no recent activity', () => {
    expect(briefingCandidate(input())).toBeNull();
  });

  it('summarises yesterday, the budget and the week’s bills', () => {
    const c = briefingCandidate(
      input({
        transactions: [
          { date: addDays(TODAY, -1), amount: -350, category: 'Food' },
        ],
        bills: [
          {
            id: 'b',
            name: 'Rent',
            amount: 12000,
            paidTotal: 0,
            dueDate: '2026-12-20',
          },
        ],
        budget: {
          totalBudgeted: 30000,
          totalSpent: 18000,
          totalRemaining: 12000,
        },
      }),
    );
    expect(c?.body).toBe(
      "You spent ₹350 yesterday. ₹12,000 of this month's budget is left. 1 bill worth ₹12,000 is due this week.",
    );
  });
});

describe('buildCandidates', () => {
  const rich = input({
    transactions: [
      { date: '2026-12-15', amount: -350, category: 'Food' },
      { date: '2026-12-10', amount: -5000, category: 'Shopping' },
      { date: '2026-11-05', amount: -2000, category: 'Shopping' },
      { date: '2026-10-12', amount: -2000, category: 'Shopping' },
    ],
    bills: [
      {
        id: 'b1',
        name: 'Electricity',
        amount: 2400,
        paidTotal: 0,
        dueDate: '2026-12-18',
      },
      {
        id: 'b2',
        name: 'Phone',
        amount: 599.5,
        paidTotal: 0,
        dueDate: '2026-12-14',
      },
    ],
    goals: [
      {
        id: 'g1',
        name: 'Laptop',
        target: 60000,
        saved: 6000,
        startDate: '2026-01-01',
        targetDate: '2026-12-31',
      },
      {
        id: 'g2',
        name: 'Trip',
        target: 20000,
        saved: 15500,
        startDate: '2026-06-01',
        targetDate: '2027-06-01',
      },
    ],
    quotes: [
      {
        symbol: 'INFY.NS',
        name: null,
        price: 1545.75,
        previousClose: 1500,
        ageHours: 1,
        held: false,
      },
    ],
    budget: {
      totalBudgeted: 30000,
      totalSpent: 31250.5,
      totalRemaining: -1250.5,
    },
  });

  it('puts the briefing first and caps the run', () => {
    const all = buildCandidates(rich);
    expect(all[0]?.kind).toBe('DAILY_BRIEFING');
    expect(all.length).toBeLessThanOrEqual(MAX_UPDATES_PER_RUN);
    expect(all[1]?.kind).toBe('BILL_DUE');
  });

  it('builds every template so it passes the guardrail on its own facts', () => {
    const everything = [
      briefingCandidate(rich)!,
      ...billCandidates(rich),
      ...spikeCandidates(rich),
      ...goalCandidates(rich),
      ...moveCandidates(rich),
    ];
    expect(everything.length).toBeGreaterThanOrEqual(7);
    for (const candidate of everything) {
      expect([candidate.dedupeKey, templatePasses(candidate)]).toEqual([
        candidate.dedupeKey,
        true,
      ]);
    }
  });

  it('a rewrite with an invented number fails the same check', () => {
    const [bill] = billCandidates(rich);
    expect(
      templatePasses({ ...bill!, body: '₹2,500 for Electricity is due soon.' }),
    ).toBe(false);
  });
});
