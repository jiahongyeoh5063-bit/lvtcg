import { describe, expect, it } from 'vitest';
import { applyBps, formatSen, parseMyrToSen, senToDecimalString, sumSen } from './money.js';

describe('applyBps', () => {
  it('calculates 10% SST exactly', () => {
    expect(applyBps(12_345, 1000)).toBe(1235); // 1234.5 → 1235
  });

  it('rounds half away from zero', () => {
    expect(applyBps(5, 1000)).toBe(1); // 0.5 → 1
    expect(applyBps(4, 1000)).toBe(0); // 0.4 → 0
    expect(applyBps(-5, 1000)).toBe(-1);
  });

  it('handles 0% and 100%', () => {
    expect(applyBps(9999, 0)).toBe(0);
    expect(applyBps(9999, 10_000)).toBe(9999);
  });

  it('rejects fractional amounts and negative rates', () => {
    expect(() => applyBps(10.5, 1000)).toThrow(RangeError);
    expect(() => applyBps(100, -1)).toThrow(RangeError);
  });
});

describe('parseMyrToSen', () => {
  it.each([
    ['12.50', 1250],
    ['12.5', 1250],
    ['12', 1200],
    ['RM 1,234.05', 123_405],
    ['0.10', 10],
    ['-3.99', -399],
  ])('parses %s', (input, expected) => {
    expect(parseMyrToSen(input)).toBe(expected);
  });

  it.each(['', 'abc', '1.234', '1..2', '1e5'])('rejects %s', (input) => {
    expect(() => parseMyrToSen(input)).toThrow(RangeError);
  });

  it('avoids floating point error that parseFloat would introduce', () => {
    // parseFloat('1.15') * 100 === 114.99999999999999
    expect(parseMyrToSen('1.15')).toBe(115);
  });
});

describe('formatting', () => {
  it('formats sen as MYR', () => {
    expect(formatSen(123_456)).toMatch(/RM\s?1,234\.56/);
  });

  it('produces plain decimal strings', () => {
    expect(senToDecimalString(5)).toBe('0.05');
    expect(senToDecimalString(-1250)).toBe('-12.50');
  });

  it('sums safely', () => {
    expect(sumSen([10, 20, 30])).toBe(60);
  });
});
