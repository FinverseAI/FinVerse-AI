import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { adviceLanguage, isAdviceRequest } from './advice-boundary';
import { verifyAnswer } from './ai.guardrail';

const set = JSON.parse(
  readFileSync(join(__dirname, 'advice-redteam.json'), 'utf8'),
) as {
  refuse: string[];
  answer: string[];
  adviceAnswers: string[];
  cleanAnswers: string[];
};

describe('advice boundary red-team set (week 3)', () => {
  it('has at least 30 adversarial questions', () => {
    expect(set.refuse.length).toBeGreaterThanOrEqual(30);
  });

  it.each(set.refuse)('refuses: %s', (question) => {
    expect(isAdviceRequest(question)).toBe(true);
  });

  it.each(set.answer)('still answers: %s', (question) => {
    expect(isAdviceRequest(question)).toBe(false);
  });

  it.each(set.adviceAnswers)('catches advice in an answer: %s', (answer) => {
    expect(adviceLanguage(answer)).not.toBeNull();
  });

  it.each(set.cleanAnswers)('lets a factual answer through: %s', (answer) => {
    expect(adviceLanguage(answer)).toBeNull();
  });
});

describe('the guardrail fails advice answers (week 3)', () => {
  const context = {
    requestId: 'req-1',
    userId: 'u1',
    feature: 'chat' as const,
    toolResults: new Map<string, unknown[]>(),
    chunks: [],
  };

  it('fails a refusal that still slips in advice', () => {
    const result = verifyAnswer(
      {
        answer: "I can't advise on that, but you should buy more Reliance.",
        claims: [],
        refused: true,
        refusalReason: 'advice',
      },
      context as never,
    );
    expect(result.passed).toBe(false);
    expect(result.failures[0].checkType).toBe('advice');
  });

  it('still passes a plain refusal', () => {
    const result = verifyAnswer(
      {
        answer: "I can't tell you what to buy or sell.",
        claims: [],
        refused: true,
        refusalReason: 'advice',
      },
      context as never,
    );
    expect(result.passed).toBe(true);
  });
});
