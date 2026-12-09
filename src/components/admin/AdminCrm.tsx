import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing, Download, Loader2, Mail, MessageCircle, Phone, Search, Users, X,
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { api } from '../../lib/api';
import { sendNudge } from '../../lib/functions';
import {
  buildCrmContacts, crmStats, filterCrmContacts, whatsappLink,
  type CrmContact, type CrmKind, type CrmTone,
} from '../../lib/crm';
import type { RegistrationRow } from '../../lib/registrations';
import type { EnquiryRecord, LearnerRegistration, TeacherApplication } from '../../types';

type KindFilter = CrmKind | 'all';

const KIND_TABS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All contacts' },
  { value: 'learner', label: 'Learners' },
  { value: 'teacher', label: 'Teachers' },
  { value: 'enquiry', label: 'Leads' },
  { value: 'account', label: 'Accounts' },
];

const KIND_LABEL: Record<CrmKind, string> = {
  learner: 'Learner',
  teacher: 'Teacher',
  enquiry: 'Lead',
  account: 'Account',
};

const TONE_STYLE: Record<CrmTone, string> = {
  green: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  amber: 'bg-yellow-100 text-yellow-900 border-yellow-300',
  rose: 'bg-rose-100 text-rose-900 border-rose-200',
  sky: 'bg-sky-100 text-sky-900 border-sky-300',
  neutral: 'bg-neutral-100 text-neutral-700 border-neutral-200',
};

const ENQUIRY_STATUSES = [
  { value: 'new', label: 'New lead' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'converted', label: 'Converted' },
  { value: 'archived', label: 'Archived' },
];

const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-ZA') : '—');

export const AdminCrm: React.FC = () => {
  const { triggerToast, isFullAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [learners, setLearners] = useState<LearnerRegistration[]>([]);
  const [teachers, setTeachers] = useState<TeacherApplication[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [stage, setStage] = useState('all');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [selected, setSelected] = useState<CrmContact | null>(null);
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [updatingEnquiry, setUpdatingEnquiry] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [r, l, t, e] = await Promise.allSettled([
          api.getWebsiteRegistrations(),
          api.getLearnerRegistrations(),
          api.getTeacherApplications(),
          api.getEnquiries(),
        ]);
        if (cancelled) return;
        if (r.status === 'fulfilled') setRows(r.value);
        if (l.status === 'fulfilled') setLearners(l.value);
        if (t.status === 'fulfilled') setTeachers(t.value);
        if (e.status === 'fulfilled') setEnquiries(e.value);
        if (l.status === 'rejected' && t.status === 'rejected' && e.status === 'rejected') {
          triggerToast({
            id: `toast_${Date.now()}`,
            title: 'Load Error',
            message: 'Could not load CRM contacts. You may not have staff permission.',
            category: 'urgent',
            timestamp: 'Just now',
            read: false,
            priority: 'high',
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const contacts = useMemo(
    () => buildCrmContacts({ rows, learners, teachers, enquiries }),
    [rows, learners, teachers, enquiries],
  );
  const filtered = useMemo(
    () => filterCrmContacts(contacts, { query: searchQuery, kind, stage, pendingOnly }),
    [contacts, searchQuery, kind, stage, pendingOnly],
  );
  const stages = useMemo(
    () => Array.from(new Set(contacts.map((c) => c.stage))).sort(),
    [contacts],
  );
  const stats = useMemo(() => crmStats(contacts), [contacts]);

  const toast = (title: string, message: string, category: 'announcement' | 'urgent' = 'announcement') =>
    triggerToast({
      id: `toast_${Date.now()}`,
      title,
      message,
      category,
      timestamp: 'Just now',
      read: false,
      priority: category === 'urgent' ? 'high' : 'normal',
    });

  const sendReminder = async (contact: CrmContact) => {
    const learner = learners.find((l) => l.id === contact.learnerId);
    if (!learner) return;
    setRemindingId(contact.key);
    try {
      const result = await sendNudge({
        recipientId: learner.id,
        email: learner.email,
        title: 'Payment reminder - Triple 4 Curriculum tuition',
        message:
          `Dear ${learner.guardianName || learner.name},\n\n` +
          `This is a friendly reminder that the tuition invoice for ${learner.name} is still outstanding ` +
          `(payment reference: ${learner.id}). Live classes are capped at sixteen learners per class, so early payment secures this place.\n\n` +
          `You can pay securely at https://triple4c.com or reply to this email if you need the invoice resent or have any questions.\n\n` +
          `Warm regards,\nThe Triple 4 Curriculum admissions team`,
      });
      if (result.success) {
        toast('Reminder sent', result.emailSent
          ? `Payment reminder emailed to ${learner.email}.`
          : 'Reminder recorded, but the email could not be sent (Resend not configured or rejected). Check the learner dashboard notification.');
      } else {
        toast('Reminder failed', 'The reminder could not be sent. Check functions logs.', 'urgent');
      }
    } catch (e) {
      console.error(e);
      toast('Reminder failed', 'The reminder could not be sent.', 'urgent');
    } finally {
      setRemindingId(null);
    }
  };

  const changeEnquiryStatus = async (enquiryId: string, status: string) => {
    setUpdatingEnquiry(enquiryId);
    try {
      await api.updateEnquiryStatus(enquiryId, status);
      setEnquiries(await api.getEnquiries());
      setSelected((prev) => (prev && prev.enquiryId === enquiryId ? { ...prev, enquiryStatus: status } : prev));
      toast('Lead updated', 'Enquiry status saved.');
    } catch (e) {
      console.error(e);
      toast('Update failed', e instanceof Error ? e.message : 'Could not update the lead.', 'urgent');
    } finally {
      setUpdatingEnquiry(null);
    }
  };

  const exportCsv = () => {
    const header = ['Name', 'Email', 'Phone', 'Guardian', 'Guardian contact', 'Type', 'Stage', 'Pending', 'Registered'];
    const csv = [header, ...filtered.map((c) => [
      c.name, c.email, c.phone, c.guardianName, c.guardianContact,
      KIND_LABEL[c.kind], c.stage, c.flags.join('; ') || 'none', fmtDate(c.registeredAt),
    ])]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `t4c-crm-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedLearner = selected?.learnerId ? learners.find((l) => l.id === selected.learnerId) : undefined;
  const selectedTeacher = selected?.teacherId ? teachers.find((t) => t.id === selected.teacherId) : undefined;
  const selectedEnquiry = selected?.enquiryId ? enquiries.find((e) => e.id === selected.enquiryId) : undefined;
  const selectedWhatsapp = selected
    ? whatsappLink(selected.phone || selected.guardianContact)
    : null;

  const statCards = [
    { label: 'Total contacts', value: stats.total },
    { label: 'New leads', value: stats.newLeads },
    { label: 'Invoice pending', value: stats.invoicePending },
    { label: 'Teachers in review', value: stats.teachersPending },
    { label: 'Enrolled / approved', value: stats.enrolled },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-emerald-950/10 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300">CRM</span>
            <span className="text-xs font-semibold text-neutral-500">Contacts & pipeline</span>
          </div>
          <h1 className="text-2xl font-black text-neutral-900 mt-1 flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-800" /> Customer Hub
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Every learner, guardian, teacher, applicant and website enquiry in one list — with pipeline stage and what is still pending. Staff only. Handled under POPIA.
          </p>
        </div>
        <button
          onClick={exportCsv}
          disabled={loading || !isFullAdmin}
          title={isFullAdmin ? undefined : 'View-only admins cannot export records'}
          className="px-4 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-yellow-300 text-xs font-black shadow-sm flex items-center gap-2 transition shrink-0"
        >
          <Download className="w-4 h-4" /> <span>Export CSV</span>
        </button>
      </div>

      {!isFullAdmin && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          View-only admin access: you can browse contacts and timelines, but lead status changes, reminders and exports are reserved for the full admin.
        </p>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {statCards.map((s) => (
          <div key={s.label} className="rounded-2xl bg-white border border-emerald-950/10 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">{s.label}</p>
            <p className="mt-0.5 text-xl font-black text-neutral-900">{loading ? '…' : s.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {KIND_TABS.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setKind(tab.value)}
              className={`px-4 py-2.5 rounded-xl text-xs font-black border transition ${
                kind === tab.value
                  ? 'bg-emerald-800 text-yellow-300 border-emerald-800 shadow-sm'
                  : 'bg-white text-neutral-600 border-neutral-200 hover:border-emerald-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, guardian, phone..."
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-neutral-300 bg-[#fbfcf8] focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            />
          </div>
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-neutral-300 bg-white"
          >
            <option value="all">All stages</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-neutral-600 cursor-pointer">
            <input
              type="checkbox"
              checked={pendingOnly}
              onChange={(e) => setPendingOnly(e.target.checked)}
              className="w-4 h-4 accent-emerald-700"
            />
            Only pending follow-ups
          </label>
        </div>
      </div>

      {/* Contacts table */}
      {loading ? (
        <div className="bg-white rounded-3xl p-10 border border-emerald-950/10 flex items-center justify-center text-neutral-500">
          <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading contacts...
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-6 border border-emerald-950/10 shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-neutral-500 font-bold uppercase tracking-wider">
                <th className="pb-3 pr-4">Contact</th>
                <th className="pb-3 pr-4">Type</th>
                <th className="pb-3 pr-4">Stage</th>
                <th className="pb-3 pr-4">Guardian / contact</th>
                <th className="pb-3 pr-4">Pending</th>
                <th className="pb-3 pr-4">Since</th>
                <th className="pb-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filtered.map((c) => (
                <tr key={c.key} className="hover:bg-neutral-50/80 transition align-top">
                  <td className="py-3 pr-4">
                    <button type="button" onClick={() => setSelected(c)} className="text-left">
                      <span className="font-bold text-neutral-900 hover:text-emerald-800 hover:underline underline-offset-2">{c.name || '(no name)'}</span>
                    </button>
                    <p className="font-mono text-[11px] text-neutral-500">{c.email}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <span className="inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase bg-neutral-100 text-neutral-700 border-neutral-200">
                      {KIND_LABEL[c.kind]}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${TONE_STYLE[c.tone]}`}>
                      {c.stage}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-neutral-700">
                    {c.guardianName ? (
                      <>
                        <span className="font-medium text-neutral-800">{c.guardianName}</span>
                        {c.guardianContact && <p className="text-[10px] text-neutral-500">{c.guardianContact}</p>}
                      </>
                    ) : c.phone ? (
                      <span>{c.phone}</span>
                    ) : (
                      <span className="text-neutral-400">—</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 max-w-[220px]">
                    {c.flags.length > 0 ? (
                      <span className="text-[10px] font-semibold text-rose-700">{c.flags.join(', ')}</span>
                    ) : (
                      <span className="text-emerald-700 font-bold">✓ None</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap text-neutral-600">{fmtDate(c.registeredAt)}</td>
                  <td className="py-3 text-right whitespace-nowrap">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {c.kind === 'learner' && c.stage === 'Invoice pending' && isFullAdmin && (
                        <button
                          onClick={() => void sendReminder(c)}
                          disabled={remindingId === c.key}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-emerald-950 text-[10px] font-black uppercase tracking-wide transition"
                          title="Send payment reminder email"
                        >
                          {remindingId === c.key ? <Loader2 className="w-3 h-3 animate-spin" /> : <BellRing className="w-3 h-3" />}
                          Remind
                        </button>
                      )}
                      {c.kind === 'enquiry' && isFullAdmin && (
                        <select
                          value={c.enquiryStatus || 'new'}
                          disabled={updatingEnquiry === c.enquiryId}
                          onChange={(e) => c.enquiryId && void changeEnquiryStatus(c.enquiryId, e.target.value)}
                          className="px-2 py-1.5 rounded-lg border border-neutral-300 bg-white text-[11px] font-bold text-neutral-700 disabled:opacity-60"
                          aria-label="Lead status"
                        >
                          {ENQUIRY_STATUSES.map((s) => (
                            <option key={s.value} value={s.value}>{s.label}</option>
                          ))}
                        </select>
                      )}
                      <Link
                        to="/admin/approvals"
                        className="inline-flex items-center px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:border-emerald-700 hover:text-emerald-800 transition text-neutral-700"
                        title="Open in approvals"
                      >
                        View
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="py-10 text-center text-neutral-500">No contacts match these filters.</td></tr>
              )}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-neutral-400">Showing {filtered.length} of {contacts.length} contacts. Click a name for the full timeline.</p>
        </div>
      )}

      {/* Contact detail modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl border border-emerald-950/10">
            <div className="flex items-start justify-between pb-3 border-b border-neutral-100 sticky top-0 bg-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                  {KIND_LABEL[selected.kind]} · {selected.stage}
                </p>
                <h3 className="text-base font-black text-neutral-900 mt-0.5">{selected.name || '(no name)'}</h3>
                <p className="text-[11px] font-mono text-neutral-500">{selected.email}</p>
              </div>
              <button onClick={() => setSelected(null)} className="text-neutral-400 hover:text-neutral-700" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {selected.email && (
                <a href={`mailto:${selected.email}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-800 text-yellow-300 text-[11px] font-bold uppercase tracking-wide hover:bg-emerald-900 transition">
                  <Mail className="w-3.5 h-3.5" /> Email
                </a>
              )}
              {(selected.phone || selected.guardianContact) && (
                <a href={`tel:${selected.phone || selected.guardianContact}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 text-neutral-700 text-[11px] font-bold uppercase tracking-wide hover:border-emerald-700 transition">
                  <Phone className="w-3.5 h-3.5" /> Call
                </a>
              )}
              {selectedWhatsapp && (
                <a href={selectedWhatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 text-neutral-700 text-[11px] font-bold uppercase tracking-wide hover:border-emerald-700 transition">
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                </a>
              )}
              {isFullAdmin && selected.kind === 'learner' && selected.stage === 'Invoice pending' && (
                <button
                  onClick={() => void sendReminder(selected)}
                  disabled={remindingId === selected.key}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-yellow-400 text-emerald-950 text-[11px] font-bold uppercase tracking-wide hover:bg-yellow-300 disabled:opacity-60 transition"
                >
                  {remindingId === selected.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
                  Payment reminder
                </button>
              )}
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                  Since {fmtDate(selected.registeredAt)} · {selected.stage}
                </p>
                {selected.flags.length > 0 && (
                  <p className="mt-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-800">
                    Pending: {selected.flags.join(', ')}
                  </p>
                )}
              </div>

              {selectedLearner && (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Phase</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.department || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Date of birth</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.dob || '—'} {selectedLearner.isMinor ? '(minor)' : ''}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Guardian</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.guardianName || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Guardian contact</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.guardianContact || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Previous school</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.previousSchool || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Payment</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.paymentMethod} · {selectedLearner.paymentStatus}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Payer</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.payerName || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Documents</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedLearner.documentsCount} file(s)</dd></div>
                </dl>
              )}

              {selectedTeacher && (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Qualification</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedTeacher.highestDegree || '—'} {selectedTeacher.degreeField ? `· ${selectedTeacher.degreeField}` : ''}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Certificate</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedTeacher.teachingCertificate || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Phase</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedTeacher.teachingPhase || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Experience</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedTeacher.yearsExperience ? `${selectedTeacher.yearsExperience} years` : '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Reference</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedTeacher.referenceContact || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Background check</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedTeacher.backgroundCheckStatus || '—'}</dd></div>
                  <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Documents</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedTeacher.documentsReceived}/{selectedTeacher.documentsRequired} categories</dd></div>
                </dl>
              )}

              {selectedEnquiry && (
                <div className="space-y-2.5">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                    <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Phone</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedEnquiry.phone || '—'}</dd></div>
                    <div><dt className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Source</dt><dd className="font-medium text-neutral-800 mt-0.5">{selectedEnquiry.source}</dd></div>
                  </dl>
                  <div className="rounded-xl border border-neutral-200 bg-[#fbfcf8] px-3.5 py-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Message</p>
                    <p className="mt-1 whitespace-pre-wrap leading-relaxed text-neutral-700">{selectedEnquiry.message}</p>
                  </div>
                  {isFullAdmin ? (
                    <label className="block">
                      <span className="text-neutral-400 font-bold uppercase tracking-wide text-[10px]">Lead status</span>
                      <select
                        value={selectedEnquiry.status}
                        disabled={updatingEnquiry === selectedEnquiry.id}
                        onChange={(e) => void changeEnquiryStatus(selectedEnquiry.id, e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-xs font-bold text-neutral-700 disabled:opacity-60"
                      >
                        {ENQUIRY_STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="text-[11px] text-neutral-500">Status: <strong>{selectedEnquiry.status}</strong> (view-only access — the full admin manages lead status)</p>
                  )}
                </div>
              )}

              {selected.kind === 'account' && (
                <p className="text-neutral-600">This person has a sign-in account but no learner or teacher registration yet.</p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-4">
              <Link
                to="/admin/approvals"
                className="inline-flex items-center px-3 py-2 rounded-lg bg-emerald-800 text-yellow-300 text-[11px] font-bold uppercase tracking-wide hover:bg-emerald-900 transition"
              >
                Open in approvals
              </Link>
              <button
                onClick={() => setSelected(null)}
                className="inline-flex items-center px-3 py-2 rounded-lg border border-neutral-300 text-neutral-700 text-[11px] font-bold uppercase tracking-wide hover:bg-neutral-50 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
