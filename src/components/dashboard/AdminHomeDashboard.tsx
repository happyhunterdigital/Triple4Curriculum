import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  GraduationCap,
  Search,
  Users,
} from 'lucide-react';
import { BentoCard, BentoGrid, BentoPill } from '../ui/Bento';
import { getLearnerRegistrations, getTeacherApplications, getUsersPaged } from '../../lib/api';
import { buildRegistrationRows, registrationCounts } from '../../lib/registrations';
import type { LearnerRegistration, TeacherApplication, User } from '../../types';

type DirectoryTab = 'staff' | 'learner';

interface DirectoryRow {
  id: string;
  name: string;
  email: string;
  detail: string;
  status: string;
  registeredAt: string;
  target: string;
}

const QUICK_LINKS = [
  { label: 'Registrations', route: 'admin/registrations' },
  { label: 'Users', route: 'admin/users' },
  { label: 'Learners', route: 'admin/learners' },
  { label: 'Approvals', route: 'admin/approvals' },
  { label: 'CRM', route: 'admin/crm' },
  { label: 'Timetable', route: 'admin/timetable' },
  { label: 'Announcements', route: 'admin/announcements' },
  { label: 'Reports', route: 'admin/reports' },
];

const STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  provisioned: 'Provisioned',
  removed: 'Removed',
  invoice_pending: 'Invoice pending',
  paid: 'Paid',
  scholarship_pending_verification: 'Scholarship review',
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
};

function statusLabel(value: string): string {
  return STATUS_LABEL[value] || value || 'Unknown';
}

function statusTone(status: string): string {
  const s = status.toLowerCase();
  if (s === 'paid' || s === 'active' || s === 'approved') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s.includes('pending') || s === 'provisioned') {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  if (s === 'removed' || s === 'rejected') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  return 'bg-neutral-100 text-neutral-700 border-neutral-200';
}

function fmtDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-ZA');
}

/**
 * Admin landing page. Every figure here comes from Firestore — the old build
 * shipped fabricated teachers, learners and KPI numbers, which made a demo
 * dashboard look like real school data. Nothing on this screen is synthetic.
 */
export const AdminHomeDashboard: React.FC = () => {
  const navigate = useNavigate();
  const go = (route: string) => navigate(`/${route.replace(/^\//, '')}`);

  const [users, setUsers] = useState<User[]>([]);
  const [learners, setLearners] = useState<LearnerRegistration[]>([]);
  const [teachers, setTeachers] = useState<TeacherApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [activeTab, setActiveTab] = useState<DirectoryTab>('staff');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [u, l, t] = await Promise.allSettled([
          getUsersPaged(500).then((page) => page.items),
          getLearnerRegistrations(500),
          getTeacherApplications(500),
        ]);
        if (cancelled) return;
        if (u.status === 'fulfilled') setUsers(u.value);
        if (l.status === 'fulfilled') setLearners(l.value);
        if (t.status === 'fulfilled') setTeachers(t.value);
        setError([u, l, t].every((r) => r.status === 'rejected'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const counts = useMemo(
    () => registrationCounts(buildRegistrationRows({ users, learners, teachers })),
    [users, learners, teachers],
  );

  const staff = useMemo(
    () => users.filter((u) => !['learner', 'student'].includes(String(u.role || '').toLowerCase())),
    [users],
  );

  const pendingReview = useMemo(
    () => learners.filter((l) => l.paymentStatus === 'invoice_pending').length
      + teachers.filter((t) => (t.status || 'pending') === 'pending').length,
    [learners, teachers],
  );

  const paidCount = useMemo(
    () => learners.filter((l) => l.paymentStatus === 'paid').length,
    [learners],
  );

  const staffRows: DirectoryRow[] = useMemo(() => staff.map((u) => ({
    id: u.id,
    name: u.name || 'Member',
    email: u.email || '',
    detail: u.departmentName || u.departmentId || String(u.role || 'Staff'),
    status: String(u.status || 'active'),
    registeredAt: u.registeredAt || u.registeredDate || '',
    target: `/admin/users?q=${encodeURIComponent(u.email || '')}`,
  })), [staff]);

  const learnerRows: DirectoryRow[] = useMemo(() => learners.map((l) => ({
    id: l.id,
    name: l.name || 'Learner',
    email: l.email || '',
    detail: [l.department, l.level].filter(Boolean).join(' · ') || '—',
    status: l.paymentStatus || 'pending',
    registeredAt: l.createdAt || '',
    target: '/admin/approvals',
  })), [learners]);

  const rows = activeTab === 'staff' ? staffRows : learnerRows;
  const availableStatuses = useMemo(() => ['All', ...Array.from(new Set(rows.map((r) => r.status)))], [rows]);

  const filteredData = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch = !q || [row.name, row.email, row.id]
        .some((value) => String(value || '').toLowerCase().includes(q));
      const matchesStatus = statusFilter === 'All' || row.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [rows, searchQuery, statusFilter]);

  const segments = [
    { label: 'Learners', value: counts.learners, tone: 'bg-[var(--color-t4c-yellow)]' },
    { label: 'Educators', value: counts.teachers, tone: 'bg-emerald-300' },
    { label: 'Account only', value: counts.accountOnly, tone: 'bg-[#E9C444]/50' },
  ];

  return (
    <div className="w-full bg-[var(--color-canvas-soft)] text-[#0F172A] font-sans antialiased -m-3 xs:-m-4 sm:-m-5 md:-m-6 lg:-m-6 xl:-m-8">
      <header className="px-5 xs:px-7 sm:px-9 lg:px-10 pt-6 sm:pt-8 pb-2 sm:pb-3 flex flex-col md:flex-row md:items-end md:justify-between gap-3">
        <div>
          <p className="text-[10px] font-mono text-[#64748B] uppercase tracking-[0.18em] flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-emerald-500" /> Institutional control
          </p>
          <h1 className="mt-1 font-display text-xl sm:text-2xl font-semibold tracking-tight">Nexus academic command</h1>
          <p className="mt-1 text-[11px] text-[#64748B]">System-wide oversight, compliance, user management, resource allocation</p>
        </div>
        <div className="flex items-center gap-2">
          <BentoPill tone="green">Triple 4C</BentoPill>
          <BentoPill tone="neutral">Superadmin</BentoPill>
        </div>
      </header>

      <div className="px-5 xs:px-7 sm:px-9 lg:px-10 py-4 sm:py-6">
        <BentoGrid>
          {/* Hero: real, email-linked website registrations */}
          <BentoCard
            accent="green"
            className="sm:col-span-2 lg:col-span-2 lg:row-span-2"
            eyebrow="Website registrations"
            icon={<GraduationCap size={16} className="text-white/60" />}
          >
            <div className="h-full flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-end gap-3">
                  <p className="font-display text-4xl sm:text-5xl font-semibold tracking-tight">
                    {loading ? '…' : counts.total.toLocaleString('en-ZA')}
                  </p>
                  <BentoPill tone="onDark">Linked by email</BentoPill>
                </div>
                <div className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  {segments.map((segment) => (
                    <span
                      key={segment.label}
                      className={segment.tone}
                      style={{ width: `${counts.total ? (segment.value / counts.total) * 100 : 0}%` }}
                    />
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-mono uppercase tracking-widest text-white/60">
                  {segments.map((segment) => (
                    <span key={segment.label}>{segment.label}: {segment.value}</span>
                  ))}
                </div>
                <p className="mt-2 text-[10px] font-mono uppercase tracking-widest text-white/50">
                  Account + learner + educator forms, folded into one person
                </p>
              </div>
              <div className="border-t border-white/10 pt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center font-mono text-[11px] font-bold text-white">A</span>
                  <div>
                    <p className="text-[11px] font-medium text-white">Admin account</p>
                    <p className="text-[10px] font-mono text-white/50">Triple 4C superadmin</p>
                  </div>
                </div>
                <button
                  onClick={() => go('admin/reports')}
                  className="inline-flex items-center gap-2 bg-[var(--color-t4c-yellow)] text-[var(--color-t4c-black)] px-4 py-2 rounded-full text-[10px] font-mono uppercase tracking-widest hover:bg-white transition-colors"
                >
                  Open reports <ArrowUpRight size={12} />
                </button>
              </div>
            </div>
          </BentoCard>

          {/* Real staff accounts */}
          <BentoCard eyebrow="Total faculty pool" icon={<Users size={16} className="text-[#64748B]" />}>
            <div className="flex items-end justify-between">
              <p className="font-display text-3xl font-semibold tracking-tight">{loading ? '…' : staff.length}</p>
              <BentoPill tone="neutral">{teachers.filter((t) => (t.status || 'pending') === 'pending').length} applications</BentoPill>
            </div>
            <p className="mt-2 text-[11px] text-[#64748B]">Staff accounts with a sign-in profile</p>
          </BentoCard>

          {/* Real approval backlog */}
          <BentoCard accent="yellow" eyebrow="Awaiting review" icon={<AlertTriangle size={16} className="text-[#B99A28]" />}>
            <div className="flex items-end justify-between">
              <p className="font-display text-3xl font-semibold tracking-tight">{loading ? '…' : pendingReview}</p>
              <BentoPill tone="yellow">Review</BentoPill>
            </div>
            <p className="mt-2 text-[11px] text-[#7A5A00]">Learner invoices and educator applications</p>
          </BentoCard>

          {/* Real payment verification count */}
          <BentoCard eyebrow="Payments verified" icon={<GraduationCap size={16} className="text-[#64748B]" />}>
            <div className="flex items-end justify-between">
              <p className="font-display text-3xl font-semibold tracking-tight">{loading ? '…' : paidCount}</p>
              <BentoPill tone="green">Paid</BentoPill>
            </div>
            <p className="mt-2 text-[11px] text-[#64748B]">Learner registrations marked paid (PayFast or EFT)</p>
          </BentoCard>

          {/* Quick actions */}
          <BentoCard eyebrow="Quick actions" icon={<ChevronRight size={16} className="text-[#64748B]" />}>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_LINKS.map((link) => (
                <button
                  key={link.route}
                  onClick={() => go(link.route)}
                  className="rounded-full border border-[#E2E8F0] px-2.5 py-1 text-[11px] text-[#334155] hover:border-[var(--color-t4c-green)] hover:text-[var(--color-t4c-green)] transition-colors"
                >
                  {link.label}
                </button>
              ))}
            </div>
          </BentoCard>

          {/* Real account directory */}
          <BentoCard
            className="sm:col-span-2 lg:col-span-4"
            padded={false}
            eyebrow="Account directory"
            title="Faculty and learner registry"
            icon={<Users size={16} className="text-[#64748B]" />}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 sm:p-4 border-b border-[#E2E8F0] bg-[#F8FAFC]">
              <div className="flex gap-1.5 bg-white p-1 rounded-lg border border-[#E2E8F0] w-fit">
                <button
                  onClick={() => { setActiveTab('staff'); setStatusFilter('All'); }}
                  className={`flex items-center gap-2 px-4 sm:px-5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-all ${activeTab === 'staff' ? 'bg-[#F1F5F9] text-[var(--color-t4c-green)] border border-[#E2E8F0] shadow-sm' : 'text-[#64748B] hover:text-[#0F172A]'}`}
                >
                  Faculty &amp; staff ({staffRows.length})
                </button>
                <button
                  onClick={() => { setActiveTab('learner'); setStatusFilter('All'); }}
                  className={`flex items-center gap-2 px-4 sm:px-5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-all ${activeTab === 'learner' ? 'bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0] shadow-sm' : 'text-[#64748B] hover:text-[#0F172A]'}`}
                >
                  Learners ({learnerRows.length})
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
                <div className="relative flex-1 sm:w-72">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    type="text"
                    placeholder="Search name, email or UID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-white border border-[#E2E8F0] rounded-lg pl-9 pr-4 py-2 text-xs sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#94A3B8]"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-white border border-[#E2E8F0] rounded-lg px-3 py-2 text-xs sm:text-sm text-[#334155] focus:outline-none"
                >
                  {availableStatuses.map((status) => (
                    <option key={status} value={status}>{status === 'All' ? 'All statuses' : statusLabel(status)}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[720px]">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-mono uppercase tracking-widest text-[#64748B]">
                    <th className="py-3 px-4 font-medium">Account</th>
                    <th className="py-3 px-4 font-medium">System key / UID</th>
                    <th className="py-3 px-4 font-medium">{activeTab === 'staff' ? 'Department' : 'Phase / level'}</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Registered</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {loading ? (
                    <tr><td colSpan={6} className="py-12 text-center text-sm text-[#64748B]">Loading accounts…</td></tr>
                  ) : error ? (
                    <tr><td colSpan={6} className="py-12 text-center text-sm text-rose-700">Could not load accounts. Check staff permissions and try again.</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center">
                        <p className="text-sm text-[#64748B]">No accounts match this filter.</p>
                        <button
                          onClick={() => { setSearchQuery(''); setStatusFilter('All'); }}
                          className="mt-2 text-xs text-[var(--color-t4c-green)] underline underline-offset-4"
                        >
                          Clear all filters
                        </button>
                      </td>
                    </tr>
                  ) : filteredData.map((row) => (
                    <tr
                      key={`${activeTab}-${row.id}`}
                      onClick={() => navigate(row.target)}
                      className="hover:bg-[#F8FAFC] cursor-pointer transition-colors group"
                    >
                      <td className="py-3 px-4">
                        <p className="text-sm font-semibold text-[#0F172A] group-hover:text-[var(--color-t4c-green)]">{row.name}</p>
                        <p className="text-xs text-[#64748B]">{row.email || 'no email recorded'}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-xs px-2 py-1 rounded bg-[#F1F5F9] border border-[#E2E8F0] text-[#334155]">{row.id}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#334155]">{row.detail}</td>
                      <td className="py-3 px-4">
                        <span className={`text-[11px] font-mono px-2 py-1 rounded-full border ${statusTone(row.status)}`}>
                          {statusLabel(row.status)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">{fmtDate(row.registeredAt)}</td>
                      <td className="py-3 px-4 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] group-hover:text-[#0F172A]">
                          Open <ChevronRight size={12} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BentoCard>
        </BentoGrid>
      </div>
    </div>
  );
};
