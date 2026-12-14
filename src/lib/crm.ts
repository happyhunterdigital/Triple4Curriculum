/**
 * CRM contact model: folds the registrations ledger (accounts + learners +
 * teacher applications, joined by email in registrations.ts) and website
 * enquiries (leads) into one searchable contact list with a pipeline stage
 * and outstanding-item flags per contact.
 *
 * Pure data-in/data-out so the pipeline logic is unit-testable without
 * Firestore. The page (AdminCrm) owns fetching + rendering.
 */
import type { EnquiryRecord, LearnerRegistration, TeacherApplication } from '../types';
import type { RegistrationRow } from './registrations';

export type CrmKind = 'learner' | 'teacher' | 'enquiry' | 'account';
export type CrmTone = 'green' | 'amber' | 'rose' | 'neutral' | 'sky';

export interface CrmContact {
  key: string;
  kind: CrmKind;
  name: string;
  email: string;
  phone: string;
  guardianName: string;
  guardianContact: string;
  stage: string;
  tone: CrmTone;
  /** Outstanding items, plain language (missing documents, etc.). */
  flags: string[];
  registeredAt: string;
  learnerId?: string;
  teacherId?: string;
  enquiryId?: string;
  accountId?: string;
  enquiryStatus?: string;
  enquiryMessage?: string;
}

export interface CrmFilter {
  query?: string;
  kind?: CrmKind | 'all';
  stage?: string;
  pendingOnly?: boolean;
}

function learnerStage(r: LearnerRegistration): { stage: string; tone: CrmTone } {
  const status = r.paymentStatus || '';
  if (status === 'paid') return { stage: 'Enrolled', tone: 'green' };
  if (status.startsWith('scholarship')) return { stage: 'Scholarship review', tone: 'sky' };
  if (status === 'invoice_pending') return { stage: 'Invoice pending', tone: 'amber' };
  return { stage: 'Registered', tone: 'neutral' };
}

function learnerFlags(r: LearnerRegistration): string[] {
  const flags: string[] = [];
  const counts = r.documentCounts ?? {
    academic: r.academicDocuments.length,
    scholarship: r.paymentDocuments.length,
    eft: r.eftProofDocuments.length,
  };
  if (counts.academic === 0) flags.push('Missing transcripts');
  const method = (r.paymentMethod || '').toLowerCase();
  if (method === 'eft' && counts.eft === 0) flags.push('Missing EFT proof');
  if (method === 'scholarship' && counts.scholarship === 0) flags.push('Missing scholarship documents');
  return flags;
}

function teacherStage(status: string): { stage: string; tone: CrmTone } {
  if (status === 'approved') return { stage: 'Approved', tone: 'green' };
  if (status === 'rejected') return { stage: 'Rejected', tone: 'rose' };
  return { stage: 'Under review', tone: 'amber' };
}

function teacherFlags(t: TeacherApplication): string[] {
  const flags: string[] = [];
  if (t.idDocuments.length === 0) flags.push('Missing ID document');
  if (t.addressDocuments.length === 0) flags.push('Missing address proof');
  if (t.degreeDocuments.length === 0) flags.push('Missing qualifications');
  if (t.resumeDocuments.length === 0) flags.push('Missing CV / resume');
  return flags;
}

const ENQUIRY_STAGE: Record<string, { stage: string; tone: CrmTone }> = {
  new: { stage: 'New lead', tone: 'amber' },
  contacted: { stage: 'Contacted', tone: 'sky' },
  converted: { stage: 'Converted', tone: 'green' },
  archived: { stage: 'Archived', tone: 'neutral' },
};

export function buildCrmContacts(input: {
  rows: RegistrationRow[];
  learners: LearnerRegistration[];
  teachers: TeacherApplication[];
  enquiries: EnquiryRecord[];
}): CrmContact[] {
  const learnerById = new Map(input.learners.map((l) => [l.id, l]));
  const teacherById = new Map(input.teachers.map((t) => [t.id, t]));
  const contacts: CrmContact[] = [];

  for (const row of input.rows) {
    const learner = row.learner ? learnerById.get(row.learner.id) : undefined;
    const teacher = row.teacher ? teacherById.get(row.teacher.id) : undefined;

    if (learner) {
      const { stage, tone } = learnerStage(learner);
      contacts.push({
        key: `learner:${learner.id}`,
        kind: 'learner',
        name: row.name || learner.name,
        email: row.email || learner.email,
        phone: '',
        guardianName: learner.guardianName,
        guardianContact: learner.guardianContact,
        stage,
        tone,
        flags: learnerFlags(learner),
        registeredAt: row.registeredAt || learner.createdAt,
        learnerId: learner.id,
        accountId: row.account ? row.uid : undefined,
      });
    } else if (teacher) {
      const { stage, tone } = teacherStage(teacher.status || 'pending');
      contacts.push({
        key: `teacher:${teacher.id}`,
        kind: 'teacher',
        name: row.name || teacher.name,
        email: row.email || teacher.email,
        phone: '',
        guardianName: '',
        guardianContact: teacher.referenceContact,
        stage,
        tone,
        flags: teacherFlags(teacher),
        registeredAt: row.registeredAt || teacher.submittedAt,
        teacherId: teacher.id,
        accountId: row.account ? row.uid : undefined,
      });
    } else if (row.account) {
      contacts.push({
        key: `account:${row.key}`,
        kind: 'account',
        name: row.name,
        email: row.email,
        phone: '',
        guardianName: '',
        guardianContact: '',
        stage: 'Account only',
        tone: 'neutral',
        flags: [],
        registeredAt: row.registeredAt,
        accountId: row.uid,
      });
    }
  }

  for (const enquiry of input.enquiries) {
    const { stage, tone } = ENQUIRY_STAGE[enquiry.status] || ENQUIRY_STAGE.new;
    contacts.push({
      key: `enquiry:${enquiry.id}`,
      kind: 'enquiry',
      name: enquiry.name,
      email: enquiry.email,
      phone: enquiry.phone,
      guardianName: '',
      guardianContact: '',
      stage,
      tone,
      flags: enquiry.status === 'new' ? ['Needs follow-up'] : [],
      registeredAt: enquiry.createdAt,
      enquiryId: enquiry.id,
      enquiryStatus: enquiry.status,
      enquiryMessage: enquiry.message,
    });
  }

  return contacts.sort((a, b) => {
    if (a.registeredAt === b.registeredAt) return a.name.localeCompare(b.name);
    if (!a.registeredAt) return 1;
    if (!b.registeredAt) return -1;
    return b.registeredAt.localeCompare(a.registeredAt);
  });
}

const PENDING_STAGES = new Set(['Invoice pending', 'Under review', 'New lead']);

export function filterCrmContacts(contacts: CrmContact[], filter: CrmFilter): CrmContact[] {
  const q = (filter.query || '').trim().toLowerCase();
  return contacts.filter((c) => {
    if (filter.kind && filter.kind !== 'all' && c.kind !== filter.kind) return false;
    if (filter.stage && filter.stage !== 'all' && c.stage !== filter.stage) return false;
    if (filter.pendingOnly && c.flags.length === 0 && !PENDING_STAGES.has(c.stage)) return false;
    if (!q) return true;
    return [c.name, c.email, c.phone, c.guardianName, c.guardianContact, c.stage]
      .some((v) => String(v ?? '').toLowerCase().includes(q));
  });
}

export interface CrmStats {
  total: number;
  newLeads: number;
  invoicePending: number;
  teachersPending: number;
  enrolled: number;
}

export function crmStats(contacts: CrmContact[]): CrmStats {
  return {
    total: contacts.length,
    newLeads: contacts.filter((c) => c.kind === 'enquiry' && c.stage === 'New lead').length,
    invoicePending: contacts.filter((c) => c.stage === 'Invoice pending').length,
    teachersPending: contacts.filter((c) => c.kind === 'teacher' && c.stage === 'Under review').length,
    enrolled: contacts.filter((c) => c.stage === 'Enrolled' || c.stage === 'Approved' || c.stage === 'Converted').length,
  };
}

/** wa.me deep link from a free-form phone number (ZA default country code). */
export function whatsappLink(phone: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.startsWith('00')) return `https://wa.me/${digits.slice(2)}`;
  if (digits.startsWith('0')) return `https://wa.me/27${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}
