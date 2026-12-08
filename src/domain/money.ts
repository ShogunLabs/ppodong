import { err, ok, type Result } from './result';

export const U64_MAX = 18_446_744_073_709_551_615n;

export type AmountError = 'empty' | 'format' | 'precision' | 'range';

/** Plain decimal text ("12", "12.5") to base units. No signs, exponents, separators or bare dots. */
export function parseAmount(text: string, decimals: number): Result<bigint, AmountError> {
  const trimmed = text.trim();
  if (trimmed === '') return err('empty');
  const match = /^([0-9]+)(?:\.([0-9]+))?$/.exec(trimmed);
  if (!match) return err('format');
  const whole = match[1]!;
  const fraction = match[2] ?? '';
  if (fraction.length > decimals) return err('precision');
  const units = BigInt(whole + fraction.padEnd(decimals, '0'));
  if (units > U64_MAX) return err('range');
  return ok(units);
}

/** Base units to plain decimal text with trailing zeros removed, for URLs and inputs. */
export function formatAmount(units: bigint, decimals: number): string {
  const { whole, fraction } = splitUnits(units, decimals);
  const trimmed = fraction.replace(/0+$/, '');
  return trimmed ? `${whole}.${trimmed}` : whole;
}

/** Base units to grouped display parts, with at least two fraction digits. */
export function formatGrouped(units: bigint, decimals: number): { whole: string; fraction: string } {
  const { whole, fraction } = splitUnits(units, decimals);
  const trimmed = fraction.replace(/0+$/, '').padEnd(Math.min(2, decimals), '0');
  return { whole: whole.replace(/\B(?=(\d{3})+(?!\d))/g, ','), fraction: trimmed };
}

function splitUnits(units: bigint, decimals: number): { whole: string; fraction: string } {
  const digits = units.toString().padStart(decimals + 1, '0');
  return { whole: digits.slice(0, digits.length - decimals), fraction: digits.slice(digits.length - decimals) };
}
