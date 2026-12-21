import {
  firstOnOrAfter,
  occurrence,
  occurrencesBetween,
  todayIstKey,
} from './recurring.dates';

describe('recurring dates (week 6)', () => {
  it('keeps the day of month from the start date', () => {
    const months = [0, 1, 2, 3].map((n) =>
      occurrence('2026-01-31', 'monthly', n),
    );
    expect(months).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
    expect(occurrence('2027-01-31', 'monthly', 1)).toBe('2027-02-28');
    expect(occurrence('2028-01-31', 'monthly', 1)).toBe('2028-02-29');
  });

  it('handles 29 February yearly and weekly steps across years', () => {
    expect([0, 1, 4].map((n) => occurrence('2028-02-29', 'yearly', n))).toEqual(
      ['2028-02-29', '2029-02-28', '2032-02-29'],
    );
    expect(occurrence('2026-12-28', 'weekly', 1)).toBe('2027-01-04');
  });

  it('lists occurrences in a window and the next one after it', () => {
    expect(
      occurrencesBetween('2026-01-15', 'monthly', '2026-03-01', '2026-05-15'),
    ).toEqual({
      dates: ['2026-03-15', '2026-04-15', '2026-05-15'],
      next: '2026-06-15',
    });
    expect(
      occurrencesBetween('2026-12-25', 'weekly', '2026-12-01', '2026-12-24'),
    ).toEqual({
      dates: [],
      next: '2026-12-25',
    });
  });

  it('stops at the limit and reports where to resume', () => {
    const { dates, next } = occurrencesBetween(
      '2020-01-06',
      'weekly',
      '2020-01-06',
      '2026-12-31',
      3,
    );
    expect(dates).toEqual(['2020-01-06', '2020-01-13', '2020-01-20']);
    expect(next).toBe('2020-01-27');
  });

  it('finds the first occurrence on or after a date', () => {
    expect(firstOnOrAfter('2026-01-31', 'monthly', '2026-02-01')).toBe(
      '2026-02-28',
    );
    expect(firstOnOrAfter('2026-01-31', 'monthly', '2026-03-31')).toBe(
      '2026-03-31',
    );
  });

  it('uses the India date', () => {
    expect(todayIstKey(new Date('2026-12-21T19:00:00Z'))).toBe('2026-12-22');
    expect(todayIstKey(new Date('2026-12-21T18:00:00Z'))).toBe('2026-12-21');
  });
});
