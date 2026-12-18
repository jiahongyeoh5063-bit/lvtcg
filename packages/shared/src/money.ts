/**
 * 金额工具。全系统的金额都是「整数 sen」（1 MYR = 100 sen），绝不用浮点数。
 *
 * 为什么：0.1 + 0.2 !== 0.3。用浮点数算钱，几千张订单汇总后会出现 1 sen 的误差，
 * 发票和对账单就对不上。整数加减乘法在 Number.MAX_SAFE_INTEGER（约 9 万亿 MYR）以内是精确的。
 */

/** 税率等比例值用基点表示：10000 bps = 100%，1000 bps = 10%。 */
export const BPS_DENOMINATOR = 10_000;

export function isSen(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertSen(value: number, label = 'amount'): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer number of sen, got ${value}`);
  }
  return value;
}

/**
 * 金额 × 比例（基点），四舍五入到最接近的 sen（0.5 远离零舍入）。
 * 全程整数运算：先乘后除，用余数判断舍入，不经过浮点数。
 */
export function applyBps(amountSen: number, bps: number): number {
  assertSen(amountSen, 'amountSen');
  if (!Number.isSafeInteger(bps) || bps < 0) {
    throw new RangeError(`bps must be a non-negative integer, got ${bps}`);
  }
  const product = amountSen * bps;
  assertSen(product, 'amountSen * bps');
  const sign = product < 0 ? -1 : 1;
  const abs = Math.abs(product);
  const quotient = Math.floor(abs / BPS_DENOMINATOR);
  const remainder = abs % BPS_DENOMINATOR;
  const rounded = remainder * 2 >= BPS_DENOMINATOR ? quotient + 1 : quotient;
  return sign * rounded;
}

export function sumSen(values: readonly number[]): number {
  let total = 0;
  for (const v of values) {
    total += assertSen(v);
  }
  return assertSen(total, 'sum');
}

/**
 * 把用户输入的金额字符串（如 "12.5"、"1,234.50"）解析成 sen。
 * 直接按字符串拆整数部分和小数部分，避免 parseFloat 带来的误差。
 */
export function parseMyrToSen(input: string): number {
  const cleaned = input
    .trim()
    .replace(/^RM\s*/i, '')
    .replace(/,/g, '');
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    throw new RangeError(`Invalid MYR amount: "${input}"`);
  }
  const [, minus, whole = '0', fraction = ''] = match;
  const sen = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return assertSen(minus ? -sen : sen);
}

const myrFormatter = new Intl.NumberFormat('en-MY', {
  style: 'currency',
  currency: 'MYR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 1250 → "RM 12.50"（具体空格由 Intl 决定） */
export function formatSen(amountSen: number): string {
  assertSen(amountSen);
  // 除以 100 只用于显示，不参与任何计算。
  return myrFormatter.format(amountSen / 100);
}

/** 1250 → "12.50"，用于 CSV 导出等不需要货币符号的场合。 */
export function senToDecimalString(amountSen: number): string {
  assertSen(amountSen);
  const sign = amountSen < 0 ? '-' : '';
  const abs = Math.abs(amountSen);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
