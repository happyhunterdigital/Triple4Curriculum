import { describe, expect, it } from 'vitest';
import {
  buildCrmContacts,
  crmStats,
  filterCrmContacts,
  whatsappLink,
  type CrmContact,
} from '../src/lib/crm';
import type { RegistrationRow } from '../src/lib/registrations';
import type { EnquiryRecord, LearnerRegistration, TeacherApplication } from '../src/types';

function learner(over: Partial<LearnerRegistration>): LearnerRegistration {
  return {
    id: 'uid-1', name: 'Sarah Khumalo', email: 'parent@example.com', department: 'Senior',
    level: '', enrollmentStatus: 'active', dob: '2015-01-01', isMinor: true,
    guardianName: 'Mrs Khumalo', guardianContact: '+27 82 000 0000', homeAddress: '1 Main Rd',
    previousSchool: 'West High', lastGrade: 'Senior', transcriptsProvided: false,
    paymentStatus: 'invoice_pending', paymentMethod: 'eft', paymentPlan: 'monthly',
    payerName: 'Mrs Khumalo', provider: 'email', documentsCount: 0,
    academicDocuments: [], paymentDocuments: [], eftProofDocuments: [],
    createdAt: '2026-11-01T09:00:00.000Z', ...over,
  };
}

function teacher(over: Partial<TeacherApplication>): TeacherApplication {
  return {
    id: 'uid-2', name: 'Dr Vance', email: 'vance@example.com', submittedAt: '2026-11-02T09:00:00.000Z',
    status: 'pending', highestDegree: 'MSc', degreeField: 'CS', teachingCertificate: 'SACE 1',
    teachingPhase: 'FET', yearsExperience: '8', referenceContact: 'dean@example.com',
    backgroundCheckStatus: 'clearance_pending', addressProofVerified: false,
    idDocuments: [], addressDocuments: [], degreeDocuments: [], resumeDocuments: [],
    documentsReceived: 0, documentsRequired: 4, ...over,
  };
}

function row(over: Partial<RegistrationRow>): RegistrationRow {
  return {
    key: 'parent@example.com', email: 'parent@example.com', name: 'Sarah Khumalo',
    uid: 'uid-1', account: true, provider: 'email', registeredAt: '2026-11-01T09:00:00.000Z',
    ...over,
  };
}

function enquiry(over: Partial<EnquiryRecord>): EnquiryRecord {
  return {
    id: 'e1', name: 'New Parent', email: 'new@example.com', phone: '082 555 0100',
    message: 'Interested in Grade 5 for my son.', status: 'new', source: 'website-contact',
    createdAt: '2026-12-01T09:00:00.000Z', ...over,
  };
}

describe('buildCrmContacts', () => {
  it('maps learners to pipeline stages with missing-document flags', () => {
    const contacts = buildCrmContacts({
      rows: [row({ learner: { id: 'uid-1', status: 'invoice_pending', detail: '', at: '' } })],
      learners: [learner({})],
      teachers: [],
      enquiries: [],
    });
    expect(contacts).toHaveLength(1);
    expect(contacts[0].kind).toBe('learner');
    expect(contacts[0].stage).toBe('Invoice pending');
    expect(contacts[0].flags).toContain('Missing transcripts');
    expect(contacts[0].flags).toContain('Missing EFT proof');
    expect(contacts[0].guardianName).toBe('Mrs Khumalo');
  });

  it('maps paid learners to Enrolled and teachers to Under review', () => {
    const contacts = buildCrmContacts({
      rows: [
        row({ learner: { id: 'uid-1', status: 'paid', detail: '', at: '' } }),
        row({
          key: 'vance@example.com', email: 'vance@example.com', name: 'Dr Vance', uid: 'uid-2',
          teacher: { id: 'uid-2', status: 'pending', detail: '', at: '' },
        }),
      ],
      learners: [learner({ paymentStatus: 'paid', academicDocuments: [{ name: 'report.pdf', size: 1, type: 'application/pdf', downloadURL: '' }] })],
      teachers: [teacher({})],
      enquiries: [enquiry({})],
    });
    const byKind = Object.fromEntries(contacts.map((c) => [c.kind, c]));
    expect(byKind.learner.stage).toBe('Enrolled');
    expect(byKind.teacher.stage).toBe('Under review');
    expect(byKind.teacher.flags).toContain('Missing ID document');
    expect(byKind.enquiry.stage).toBe('New lead');
    expect(byKind.enquiry.flags).toContain('Needs follow-up');
  });

  it('includes account-only rows and sorts newest first', () => {
    const contacts = buildCrmContacts({
      rows: [row({ key: 'a@example.com', email: 'a@example.com', name: 'Old', registeredAt: '2026-01-01T00:00:00.000Z' })],
      learners: [],
      teachers: [],
      enquiries: [enquiry({})],
    });
    expect(contacts.map((c) => c.kind)).toEqual(['enquiry', 'account']);
  });
});

describe('filterCrmContacts + crmStats', () => {
  const contacts: CrmContact[] = buildCrmContacts({
    rows: [
      row({ learner: { id: 'uid-1', status: 'invoice_pending', detail: '', at: '' } }),
      row({
        key: 'vance@example.com', email: 'vance@example.com', name: 'Dr Vance', uid: 'uid-2',
        teacher: { id: 'uid-2', status: 'pending', detail: '', at: '' },
      }),
    ],
    learners: [learner({})],
    teachers: [teacher({})],
    enquiries: [enquiry({})],
  });

  it('filters by kind, stage and pending-only', () => {
    expect(filterCrmContacts(contacts, { kind: 'teacher' })).toHaveLength(1);
    expect(filterCrmContacts(contacts, { stage: 'Invoice pending' })).toHaveLength(1);
    expect(filterCrmContacts(contacts, { pendingOnly: true })).toHaveLength(3);
  });

  it('searches name, email and guardian', () => {
    expect(filterCrmContacts(contacts, { query: 'khumalo' })).toHaveLength(1);
    expect(filterCrmContacts(contacts, { query: 'new@example' })).toHaveLength(1);
    expect(filterCrmContacts(contacts, { query: 'nope' })).toHaveLength(0);
  });

  it('counts headline stats', () => {
    expect(crmStats(contacts)).toEqual({
      total: 3, newLeads: 1, invoicePending: 1, teachersPending: 1, enrolled: 0,
    });
  });
});

describe('whatsappLink', () => {
  it('normalises ZA numbers and rejects short ones', () => {
    expect(whatsappLink('082 555 0100')).toBe('https://wa.me/27825550100');
    expect(whatsappLink('+27 82 555 0100')).toBe('https://wa.me/27825550100');
    expect(whatsappLink('123')).toBeNull();
    expect(whatsappLink('')).toBeNull();
  });
});
