import React, { useState } from 'react';
import { Check, Copy, Landmark } from 'lucide-react';
import { EFT_BANK_DETAILS, eftDetailsText } from '../lib/eft';

interface EftDetailsProps {
  /** Payment reference to quote (generated from the learner uid at sign-up). */
  reference?: string;
  /** Smaller layout for dashboards / admin tables. */
  compact?: boolean;
  showTitle?: boolean;
}

/** First-party bank details for paying by EFT instead of PayFast. */
export const EftDetails: React.FC<EftDetailsProps> = ({ reference, compact = false, showTitle = true }) => {
  const [copied, setCopied] = useState<string | null>(null);
  const d = EFT_BANK_DETAILS;

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      // Clipboard can be blocked (insecure context / permissions) — the text
      // is selectable, so the visitor can still copy it manually.
      setCopied(null);
    }
  };

  const rows: Array<[string, string]> = [
    ['Bank', d.bank],
    ['Account holder', d.accountHolder],
    ['Account type', d.accountType],
    ['Account number', d.accountNumber],
    ['Branch code', `${d.branchCode} (${d.branchName})`],
    ['SWIFT', d.swift],
  ];
  if (reference) rows.push(['Reference', reference]);

  return (
    <div className={`rounded-[12px] border border-[#E2E8F0] bg-white ${compact ? 'p-3' : 'p-4'}`}>
      {showTitle && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-[var(--color-t4c-black)]">
            <Landmark size={16} className="text-[var(--color-t4c-green)]" /> Pay by EFT / bank transfer
          </p>
          <button
            type="button"
            onClick={() => void copy('all', eftDetailsText(reference))}
            className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-neutral-700 hover:border-[var(--color-t4c-green)] transition-colors"
          >
            {copied === 'all' ? <Check size={12} /> : <Copy size={12} />}
            {copied === 'all' ? 'Copied' : 'Copy all'}
          </button>
        </div>
      )}
      <dl className={`grid gap-x-4 gap-y-2 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">{label}</dt>
            <dd className="mt-0.5 flex items-start gap-1.5 break-words font-mono text-xs text-[var(--color-t4c-black)]">
              <span className="min-w-0 break-all">{value}</span>
              <button
                type="button"
                onClick={() => void copy(label, value)}
                aria-label={`Copy ${label}`}
                className="shrink-0 rounded p-0.5 text-neutral-400 hover:text-[var(--color-t4c-green)] transition-colors"
              >
                {copied === label ? <Check size={12} className="text-emerald-700" /> : <Copy size={12} />}
              </button>
            </dd>
          </div>
        ))}
      </dl>
      {reference && (
        <p className="mt-3 text-[11px] leading-relaxed text-neutral-600">
          Quote <span className="font-mono font-bold">{reference}</span> as the payment reference so we can
          match your deposit. Upload the proof of payment below; admissions verifies it before your place
          is confirmed.
        </p>
      )}
    </div>
  );
};
