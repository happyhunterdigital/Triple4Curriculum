import { useState } from 'react';
import { FEE_TIERS, tierFeeRange, type Currency, type PhaseKey } from '../../data/fees';

const FEATURES: Record<PhaseKey, string[]> = {
  foundation: ['Daily synchronized classes capped at 16', 'All required subjects', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'],
  intermediate: ['Daily synchronized classes capped at 16', 'All required subjects', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'],
  senior: ['Daily synchronized classes capped at 16', 'All required subjects', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'],
  fet: ['Daily synchronized classes capped at 16', 'All required subjects · Exam preparation', 'International curriculum', 'Live + recorded sessions', 'Assessments & progress reports', 'Homework · PE · Games · Extra activities'],
};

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
        {FEE_TIERS.map(t => {
          const accent = t.key === 'fet';
          const features = FEATURES[t.key];
          return (
            <div key={t.key} className={`rounded-[16px] border p-5 sm:p-6 flex flex-col ${accent ? 'bg-[var(--color-t4c-green)] text-white border-[var(--color-t4c-green)] shadow-lg' : 'bg-white border-[var(--color-t4c-black)]/10'}`}>
              <p className={`text-[11px] font-mono uppercase tracking-widest ${accent ? 'text-[var(--color-t4c-yellow)]' : 'text-[var(--color-t4c-green)]'}`}>{t.grades}</p>
              <h3 className="mt-1 font-display font-semibold leading-tight text-[18px]">{t.label}</h3>
              <p className={`mt-3 font-display font-bold tracking-tight text-[22px] ${accent ? 'text-white' : 'text-[var(--color-t4c-black)]'}`}>{tierFeeRange(t, cur)}<span className={`text-xs font-mono font-normal ml-1 ${accent ? 'text-white/70' : 'text-neutral-500'}`}>/ mo</span></p>
              <ul className="mt-4 space-y-1.5 text-xs leading-relaxed flex-1">
                {features.slice(0, teaser ? 3 : 10).map(f => (
                  <li key={f} className={`flex gap-2 ${accent ? 'text-white/90' : 'text-neutral-700'}`}><span className={accent ? 'text-[var(--color-t4c-yellow)]' : 'text-[var(--color-t4c-green)]'}>·</span>{f}</li>
                ))}
              </ul>
              {!teaser && <p className={`mt-4 text-[11px] ${accent ? 'text-white/60' : 'text-neutral-500'}`}>FET follows the Cambridge pathway through to final exams.</p>}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-neutral-500 max-w-[80ch]">Annual registration &amp; application fee applies. Exclusive of all final exam fees including Cambridge International Grade 12 final exams and yearly Cambridge International registration (variable). Invoiced at the payment-date exchange rate. Payments in Zar (R), USD ($) or GBP (£).</p>
    </div>
  );
}
