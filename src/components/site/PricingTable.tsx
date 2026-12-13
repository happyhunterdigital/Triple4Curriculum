import { useState } from 'react';

type Currency = 'ZAR' | 'USD' | 'GBP';
type FeeRange = { min: number; max: number };
type Tier = {
  key: string;
  label: string;
  grades: string;
  zar: FeeRange;
  usd: FeeRange;
  gbp: FeeRange;
  features: string[];
  accent?: boolean;
};

const TIERS: Tier[] = [
  // PDF: "ONLINE AND HOMESCHOOL ENROLLMENT FEES" - per-phase monthly ranges.
  { key: 'foundation', label: 'Foundation Phase', grades: 'Grade R-3', zar: { min: 2000, max: 2500 }, usd: { min: 200, max: 300 }, gbp: { min: 180, max: 200 }, features: ['Daily synchronized classes capped at 16', 'All required subjects', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'] },
  { key: 'intermediate', label: 'Intermediate Phase', grades: 'Grade 4-6', zar: { min: 3000, max: 3500 }, usd: { min: 400, max: 500 }, gbp: { min: 240, max: 280 }, features: ['Daily synchronized classes capped at 16', 'All required subjects', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'] },
  { key: 'senior', label: 'Senior Phase', grades: 'Grade 7-9', zar: { min: 4000, max: 4700 }, usd: { min: 500, max: 600 }, gbp: { min: 300, max: 380 }, features: ['Daily synchronized classes capped at 16', 'All required subjects', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'] },
  { key: 'fet', label: 'FET Phase', grades: 'Grade 10-12', zar: { min: 5000, max: 5800 }, usd: { min: 600, max: 700 }, gbp: { min: 400, max: 500 }, features: ['Daily synchronized classes capped at 16', 'All required subjects · Exam preparation', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'], accent: true },
];

function formatRange({ min, max }: FeeRange, c: Currency) {
  if (c === 'ZAR') return `R${min.toLocaleString('en-ZA')} - R${max.toLocaleString('en-ZA')}`;
  if (c === 'USD') return `$${min} - $${max}`;
  return `£${min} - £${max}`;
}

function format(t: Tier, c: Currency) {
  if (c === 'ZAR') return formatRange(t.zar, c);
  if (c === 'USD') return formatRange(t.usd, c);
  return formatRange(t.gbp, c);
}

export function PricingTable({ teaser = false }: { teaser?: boolean }) {
  const [cur, setCur] = useState<Currency>('ZAR');
  return (
    <div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs font-mono uppercase tracking-widest text-neutral-500">Monthly tuition · Pay in {cur === 'ZAR' ? 'Zar (R)' : cur === 'USD' ? 'USD ($)' : 'GBP (£)'}</p>
        <div className="inline-flex rounded-full border border-[var(--color-t4c-black)]/10 overflow-hidden bg-white">
          {(['ZAR','USD','GBP'] as Currency[]).map(k => (
            <button key={k} onClick={() => setCur(k)} className={`min-h-11 px-3.5 py-2 text-xs font-bold ${cur===k ? 'bg-[var(--color-t4c-black)] text-white' : 'text-neutral-700 hover:bg-neutral-50'}`}>{k}</button>
          ))}
        </div>
      </div>

      <div className={`mt-4 grid gap-4 sm:gap-5 ${teaser ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'}`}>
        {TIERS.map(t => (
          <div key={t.key} className={`rounded-[16px] border p-5 sm:p-6 flex flex-col ${t.accent ? 'bg-[var(--color-t4c-green)] text-white border-[var(--color-t4c-green)] shadow-lg' : 'bg-white border-[var(--color-t4c-black)]/10'}`}>
            <p className={`text-[11px] font-mono uppercase tracking-widest ${t.accent ? 'text-[var(--color-t4c-yellow)]' : 'text-[var(--color-t4c-green)]'}`}>{t.grades}</p>
            <h3 className="mt-1 font-display font-semibold leading-tight text-[18px]">{t.label}</h3>
            <p className={`mt-3 font-display font-bold tracking-tight text-[22px] ${t.accent ? 'text-white' : 'text-[var(--color-t4c-black)]'}`}>{format(t, cur)}<span className={`text-xs font-mono font-normal ml-1 ${t.accent ? 'text-white/70' : 'text-neutral-500'}`}>/ mo</span></p>
            <ul className="mt-4 space-y-1.5 text-xs leading-relaxed flex-1">
              {t.features.slice(0, teaser ? 3 : 10).map(f => (
                <li key={f} className={`flex gap-2 ${t.accent ? 'text-white/90' : 'text-neutral-700'}`}><span className={t.accent ? 'text-[var(--color-t4c-yellow)]' : 'text-[var(--color-t4c-green)]'}>·</span>{f}</li>
              ))}
            </ul>
            {!teaser && <p className={`mt-4 text-[11px] ${t.accent ? 'text-white/60' : 'text-neutral-500'}`}>FET follows the Cambridge pathway through to final exams.</p>}
          </div>
        ))}
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-neutral-500 max-w-[80ch]">Annual registration &amp; application fee applies. Exclusive of all final exam fees including Cambridge International Grade 12 final exams and yearly Cambridge International registration (variable). Invoiced at the payment-date exchange rate. Payments in Zar (R), USD ($) or GBP (£).</p>
    </div>
  );
}
