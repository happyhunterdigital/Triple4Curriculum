import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  GraduationCap,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { api } from '../../lib/api';
import {
  filterRegistrationRows,
  isAccountOnly,
  registrationCounts,
  type RegistrationFilterKind,
  type RegistrationRow,
} from '../../lib/registrations';

const KIND_TABS: Array<{ value: RegistrationFilterKind; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'learner', label: 'Learners' },
  { value: 'teacher', label: 'Teacher applicants' },
  { value: 'account-only', label: 'Account only' },
];

const LEARNER_STATUS_LABEL: Record<string, string> = {
  paid: 'Paid',
  invoice_pending: 'Invoice pending',
  scholarship_pending_verification: 'Scholarship review',
  active: 'Active',
};

const TEACHER_STATUS_LABEL: Record<string, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
};

function statusPill(tone: 'emerald' | 'yellow' | 'sky' | 'rose' | 'neutral'): string {
  const tones: Record<string, string> = {
    emerald: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    yellow: 'bg-yellow-100 text-yellow-900 border-yellow-300',
    sky: 'bg-sky-100 text-sky-900 border-sky-300',
    rose: 'bg-rose-100 text-rose-900 border-rose-200',
    neutral: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  };
  return `inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${tones[tone]}`;
}

function learnerTone(status: string): 'emerald' | 'yellow' | 'sky' | 'neutral' {
  if (status === 'paid') return 'emerald';
  if (status === 'invoice_pending') return 'yellow';
  if (status.startsWith('scholarship')) return 'sky';
  return 'neutral';
}

function teacherTone(status: string): 'emerald' | 'yellow' | 'rose' | 'neutral' {
  if (status === 'approved') return 'emerald';
  if (status === 'pending') return 'yellow';
  if (status === 'rejected') return 'rose';
  return 'neutral';
}

function fmtWhen(iso: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' });
}

function providerLabel(provider: string): string {
  if (provider === 'google') return 'Google';
  if (provider === 'email') return 'Email';
  return provider || '—';
}

export const AdminRegistrations: React.FC = () => {
  const { triggerToast } = useAuth();
  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<RegistrationFilterKind>('all');

  const load = useCallback(async (initial: boolean) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const items = await api.getWebsiteRegistrations();
      setRows(items);
    } catch (e) {
      console.error(e);
      triggerToast({
        id: `toast_${Date.now()}`,
        title: '⚠️ Load Error',
        message: 'Could not load website registrations. You may not have staff permission.',
        category: 'urgent',
        timestamp: 'Just now',
        read: false,
        priority: 'high',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const counts = useMemo(() => registrationCounts(rows), [rows]);
  const filtered = useMemo(() => filterRegistrationRows(rows, { query, kind }), [rows, query, kind]);

  const exportCsv = () => {
    const header = [
      'Name', 'Email', 'Registration', 'Status', 'Provider', 'Signed up',
      'UID', 'Account status', 'Learner detail', 'Teacher detail',
    ];
    const rowsForCsv = filtered.map((row) => {
      const types = [
        row.learner ? 'Learner' : '',
        row.teacher ? 'Teacher applicant' : '',
      ].filter(Boolean).join(' + ') || 'Account only';
      const statuses = [
        row.learner ? `Learner: ${LEARNER_STATUS_LABEL[row.learner.status] || row.learner.status || 'unknown'}` : '',
        row.teacher ? `Teacher: ${TEACHER_STATUS_LABEL[row.teacher.status] || row.teacher.status || 'unknown'}` : '',
      ].filter(Boolean).join('; ');
      return [
        row.name, row.email, types, statuses, providerLabel(row.provider),
        row.registeredAt ? new Date(row.registeredAt).toLocaleString('en-ZA') : '',
        row.uid || '', row.accountStatus || '', row.learner?.detail || '', row.teacher?.detail || '',
      ];
    });
    const csv = [header, ...rowsForCsv]
      .map((line) => line.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `t4c-website-registrations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-emerald-950/10 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
              Admissions
            </span>
            <span className="text-xs font-semibold text-neutral-500">
              Linked by email
            </span>
          </div>
          <h1 className="text-2xl font-black text-neutral-900 mt-1 flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-800" /> Website Registrations
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Every learner and educator sign-up from the website, folded into one row per email
            (account + registration form). Staff only. Handled under POPIA.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void load(false)}
            disabled={loading || refreshing}
            className="px-3 py-2.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 disabled:opacity-50 text-neutral-700 text-xs font-bold flex items-center gap-2 transition"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={exportCsv}
            disabled={loading || filtered.length === 0}
            className="px-4 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-yellow-300 text-xs font-black shadow-sm flex items-center gap-2 transition"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV ({filtered.length})</span>
          </button>
        </div>
      </div>

      {/* Summary chips */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total registrations', value: counts.total, tone: 'text-neutral-900' },
          { label: 'Learners', value: counts.learners, tone: 'text-emerald-800' },
          { label: 'Teacher applicants', value: counts.teachers, tone: 'text-sky-800' },
          { label: 'Account only', value: counts.accountOnly, tone: 'text-yellow-800' },
        ].map((chip) => (
          <div key={chip.label} className="bg-white rounded-2xl p-4 border border-emerald-950/10 shadow-xs">
            <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider">{chip.label}</p>
            <p className={`text-2xl font-black mt-1 ${chip.tone}`}>{chip.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-3xl p-6 border border-emerald-950/10 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 rounded-xl bg-neutral-100 p-1">
            {KIND_TABS.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setKind(tab.value)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                  kind === tab.value
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search email, name, UID, degree..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-neutral-300 bg-[#fbfcf8] focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            />
          </div>
        </div>

        {loading ? (
          <div className="h-64 flex items-center justify-center text-neutral-500">
            <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading registrations...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-neutral-600">
            <Users className="w-16 h-16 mx-auto mb-4 opacity-40" />
            <p>
              No registrations found
              {query || kind !== 'all' ? ' for this filter' : ''}.
            </p>
            <p className="text-xs mt-2 text-neutral-500">
              Sign-ups appear here as soon as someone completes registration at /onboarding.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 text-neutral-500 font-bold uppercase tracking-wider">
                  <th className="pb-3 pr-4">Person</th>
                  <th className="pb-3 pr-4">Email</th>
                  <th className="pb-3 pr-4">Registration</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 pr-4">Provider</th>
                  <th className="pb-3">Signed up</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filtered.map((row) => (
                  <tr key={row.key} className="hover:bg-neutral-50/80 transition align-top">
                    <td className="py-3 pr-4 min-w-[180px]">
                      <p className="font-bold text-neutral-900">{row.name || '(name not supplied)'}</p>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-neutral-400">
                          {row.uid ? row.uid.slice(0, 12) : 'no account'}
                          {!row.account && row.uid ? ' · form only' : ''}
                        </span>
                        {row.account && row.email && (
                          <Link
                            to={`/admin/users?q=${encodeURIComponent(row.email)}`}
                            className="text-[10px] font-bold text-emerald-800 hover:text-emerald-950 hover:underline"
                          >
                            View account
                          </Link>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4 min-w-[200px]">
                      {row.email ? (
                        <a
                          href={`mailto:${row.email}`}
                          className="font-mono text-[11px] text-emerald-800 hover:text-emerald-950 hover:underline inline-flex items-center gap-1 break-all"
                          title={`Email ${row.email}`}
                        >
                          <Mail className="w-3 h-3 shrink-0" />
                          {row.email}
                        </a>
                      ) : (
                        <span className="font-mono text-[11px] text-amber-700">missing email</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1">
                        {row.learner && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 text-[10px] font-bold whitespace-nowrap">
                            <GraduationCap className="w-3 h-3" /> Learner
                          </span>
                        )}
                        {row.teacher && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200 text-[10px] font-bold whitespace-nowrap">
                            <ShieldCheck className="w-3 h-3" /> Teacher applicant
                          </span>
                        )}
                        {isAccountOnly(row) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-yellow-50 text-yellow-900 border border-yellow-200 text-[10px] font-bold whitespace-nowrap">
                            <UserPlus className="w-3 h-3" /> Account only
                          </span>
                        )}
                        {row.accountStatus === 'removed' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-200 text-neutral-700 border border-neutral-300 text-[10px] font-bold whitespace-nowrap">
                            <ShieldAlert className="w-3 h-3" /> Account removed
                          </span>
                        )}
                      </div>
                      {(row.learner?.detail || row.teacher?.detail) && (
                        <p className="text-[10px] text-neutral-500 mt-1">
                          {row.learner?.detail || row.teacher?.detail}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 space-y-1">
                      {row.learner && (
                        <div>
                          <span className={statusPill(learnerTone(row.learner.status))}>
                            Learner: {LEARNER_STATUS_LABEL[row.learner.status] || row.learner.status || 'unknown'}
                          </span>
                        </div>
                      )}
                      {row.teacher && (
                        <div>
                          <span className={statusPill(teacherTone(row.teacher.status))}>
                            Teacher: {TEACHER_STATUS_LABEL[row.teacher.status] || row.teacher.status || 'unknown'}
                          </span>
                        </div>
                      )}
                      {isAccountOnly(row) && (
                        <span className={statusPill('neutral')}>Form not completed</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-neutral-700 whitespace-nowrap">
                      {providerLabel(row.provider)}
                    </td>
                    <td className="py-3 text-neutral-600 whitespace-nowrap" title={row.registeredAt || ''}>
                      {fmtWhen(row.registeredAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[11px] text-neutral-500 px-1">
        Rows are joined on the email used at sign-up. An admin-provisioned account (created in
        Users &amp; Roles) is not a website registration and is excluded until the person registers
        themselves.
      </p>
    </div>
  );
};
