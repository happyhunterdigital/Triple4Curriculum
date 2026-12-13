/**
 * Tuition fees - single source of truth for the website pricing table and
 * the website chatbot. Figures come from the "Online and Homeschool
 * Enrollment Fees" schedule (December 2026): each phase is a monthly range.
 */
export type Currency = 'ZAR' | 'USD' | 'GBP';
export type PhaseKey = 'foundation' | 'intermediate' | 'senior' | 'fet';

export interface FeeRange {
  min: number;
  max: number;
}

export interface FeeTier {
  key: PhaseKey;
  label: string;
  grades: string;
  zar: FeeRange;
  usd: FeeRange;
  gbp: FeeRange;
}

export const FEE_TIERS: FeeTier[] = [
  { key: 'foundation', label: 'Foundation Phase', grades: 'Grade R-3', zar: { min: 2000, max: 2500 }, usd: { min: 200, max: 300 }, gbp: { min: 180, max: 200 } },
  { key: 'intermediate', label: 'Intermediate Phase', grades: 'Grade 4-6', zar: { min: 3000, max: 3500 }, usd: { min: 400, max: 500 }, gbp: { min: 240, max: 280 } },
  { key: 'senior', label: 'Senior Phase', grades: 'Grade 7-9', zar: { min: 4000, max: 4700 }, usd: { min: 500, max: 600 }, gbp: { min: 300, max: 380 } },
  { key: 'fet', label: 'FET Phase', grades: 'Grade 10-12', zar: { min: 5000, max: 5800 }, usd: { min: 600, max: 700 }, gbp: { min: 400, max: 500 } },
];

export function feeTier(key: PhaseKey): FeeTier {
  const tier = FEE_TIERS.find((t) => t.key === key);
  if (!tier) throw new Error(`Unknown phase: ${key}`);
  return tier;
}

export function formatFeeRange({ min, max }: FeeRange, c: Currency): string {
  if (c === 'ZAR') return `R${min.toLocaleString('en-US')} - R${max.toLocaleString('en-US')}`;
  if (c === 'USD') return `$${min} - $${max}`;
  return `£${min} - £${max}`;
}

export function tierFeeRange(tier: FeeTier, c: Currency): string {
  return formatFeeRange(c === 'ZAR' ? tier.zar : c === 'USD' ? tier.usd : tier.gbp, c);
}
