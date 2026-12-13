import { afterEach, describe, expect, it } from 'vitest';
import { dateLabel, dayName, setToday } from '../src/ui/format.js';

afterEach(() => setToday('2026-12-15'));

describe('fictional desk calendar labels', () => {
  it('keeps relative labels anchored to the selected demo day', () => {
    setToday('2027-01-01');
    expect(dayName(0)).toBe('today');
    expect(dayName(1)).toBe('tomorrow');
    expect(dayName(-1)).toBe('Thu Dec 31');
    expect(dayName(2)).toBe('Sun Jan 3');
  });

  it('handles leap days and month boundaries in UTC', () => {
    setToday('2028-02-28');
    expect(dateLabel(0)).toBe('Feb 28');
    expect(dateLabel(1)).toBe('Feb 29');
    expect(dateLabel(2)).toBe('Mar 1');
    expect(dayName(2)).toBe('Wed Mar 1');
  });

  it('leaves missing dates blank without hiding day zero', () => {
    setToday('2027-01-01');
    expect(dateLabel(null)).toBe('');
    expect(dateLabel(undefined)).toBe('');
    expect(dateLabel(0)).toBe('Jan 1');
  });
});
