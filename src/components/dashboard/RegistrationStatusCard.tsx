import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Clock } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { BentoCard } from '../ui/Bento';
import { useAuth } from '../../lib/authContext';
import { getDb } from '../../lib/firebase';
import {
  PHASE_LABELS,
  PAYMENT_METHOD_LABELS,
  completenessPercent,
  learnerPaymentPending,
  learnerPendingItems,
  teacherPendingItems,
} from '../../lib/registrationStatus';

type DocFile = { name?: string };

function filesOf(value: unknown): DocFile[] {
  return Array.isArray(value) ? value.filter((f) => f && typeof f === 'object') : [];
}

function fmtDate(value: unknown): string {
  const d = (value as { toDate?: () => Date } | undefined)?.toDate?.();
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-ZA') : '—';
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const NOT_YET = 'Not submitted yet';

function Field({ label, value, pending }: { label: string; value: string; pending?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">{label}</dt>
      <dd className={`mt-0.5 truncate text-sm ${pending ? 'font-medium text-amber-700' : 'font-medium text-[#0F172A]'}`} title={value}>
        {value || NOT_YET}
      </dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3.5">
      <h3 className="text-[10px] font-bold uppercase tracking-widest text-[#64748B]">{title}</h3>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function DocsList({ files }: { files: DocFile[] }) {
  if (files.length === 0) return <p className="text-sm font-medium text-amber-700">{NOT_YET}</p>;
  return (
    <ul className="space-y-1">
      {files.slice(0, 4).map((f, i) => (
        <li key={`${f.name || 'file'}-${i}`} className="truncate text-xs text-[#334155]" title={f.name}>
          • {f.name || 'Document'}
        </li>
      ))}
      {files.length > 4 && <li className="text-[11px] text-[#64748B]">+{files.length - 4} more</li>}
    </ul>
  );
}

function StatusPill({ tone, text }: { tone: 'green' | 'amber' | 'rose' | 'neutral'; text: string }) {
  const styles = {
    green: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]',
    amber: 'border-[#EFD98A] bg-[#FDF6DC] text-[#92400E]',
    rose: 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]',
    neutral: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
  }[tone];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${styles}`}>
      {text}
    </span>
  );
}

function SummaryStrip({ items }: { items: { label: string; value: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-xl bg-[#FAF9F5] border border-[#E2E8F0] px-3.5 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">{item.label}</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-[#0F172A]" title={item.value}>{item.value}</p>
        </div>
      ))}
    </div>
  );
}

function ProgressBar({ percent }: { percent: number }) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-[#64748B]">
        <span>Profile completeness</span>
        <span>{percent}%</span>
      </div>
      <div className="mt-1.5 h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--color-t4c-green)] transition-all duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function PendingPanel({ items, note, tone = 'amber' }: { items: string[]; note: string; tone?: 'amber' | 'green' | 'rose' }) {
  if (tone === 'rose') {
    return (
      <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-[#991B1B]">
          <AlertTriangle size={15} className="shrink-0" /> Application rejected
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#991B1B]">{note}</p>
      </div>
    );
  }
  if (tone === 'green') {
    return (
      <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-[#166534]">
          <CheckCircle2 size={15} className="shrink-0" /> Everything submitted
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#166534]">{note}</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-[#EFD98A] bg-[#FDF6DC] px-4 py-3.5">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#92400E]">
        <Clock size={15} className="shrink-0" /> Still pending — {items.length} item{items.length === 1 ? '' : 's'}
      </p>
      <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item} className="flex items-center gap-1.5 text-xs font-medium text-[#92400E]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D97706]" /> {item}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] leading-relaxed text-[#92400E]">{note}</p>
    </div>
  );
}

/* ─────────────────────────────── Learner record ─────────────────────────────── */

function LearnerRegistrationCard({ data }: { data: Record<string, any> }) {
  const personal = data.personal || {};
  const academic = data.academic || {};
  const legal = data.legal || {};
  const payment = data.payment || {};
  const guardian = personal.guardian || {};

  const transcriptFiles = filesOf(academic.documents);
  const scholarshipFiles = filesOf(payment.documents);
  const eftFiles = filesOf(payment.eft?.documents);
  const pendingCore = learnerPendingItems({
    dob: str(personal.dob),
    homeAddress: str(personal.homeAddress),
    previousSchool: str(academic.previousSchool),
    paymentMethod: str(payment.method),
    uploadCounts: {
      learnerTranscripts: transcriptFiles.length,
      eftProof: eftFiles.length,
      scholarshipDoc: scholarshipFiles.length,
    },
  });
  const coreTotal = 4 + (payment.method === 'eft' || payment.method === 'scholarship' ? 1 : 0);
  const percent = completenessPercent(coreTotal, pendingCore.length);
  const paymentPending = learnerPaymentPending(str(payment.status));
  const pendingItems = [...pendingCore, ...(paymentPending ? ['Tuition payment'] : [])];
  const docsTotal = transcriptFiles.length + scholarshipFiles.length + eftFiles.length;

  const paymentStatusText =
    payment.status === 'paid' ? 'Paid'
    : str(payment.status).startsWith('scholarship') ? 'Scholarship review'
    : 'Invoice pending';

  return (
    <BentoCard
      eyebrow="Registration"
      title="My registration"
      icon={<ClipboardList size={16} className="text-[var(--color-t4c-green)]" />}
      className="lg:col-span-4"
      action={<StatusPill tone={payment.status === 'paid' ? 'green' : 'amber'} text={paymentStatusText} />}
    >
      <div className="space-y-4">
        <SummaryStrip items={[
          { label: 'Submitted', value: fmtDate(data.createdAt) },
          { label: 'Phase', value: PHASE_LABELS[str(data.department)] || str(data.department) || '—' },
          { label: 'Documents', value: `${docsTotal} file${docsTotal === 1 ? '' : 's'}` },
          { label: 'Pending', value: pendingItems.length ? `${pendingItems.length} item${pendingItems.length === 1 ? '' : 's'}` : 'Complete' },
        ]} />
        <ProgressBar percent={percent} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Section title="Personal details">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Full name" value={str(data.name)} />
              <Field label="Login email" value={str(data.email)} />
              <Field label="Date of birth" value={str(personal.dob)} pending={!str(personal.dob)} />
              <Field label="Home address" value={str(personal.homeAddress)} pending={!str(personal.homeAddress)} />
              {(guardian.name || personal.isMinor) && (
                <>
                  <Field label="Guardian name" value={str(guardian.name)} pending={!str(guardian.name)} />
                  <Field label="Guardian contact" value={str(guardian.contact)} pending={!str(guardian.contact)} />
                </>
              )}
            </dl>
          </Section>

          <Section title="Schooling">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Phase" value={PHASE_LABELS[str(data.department)] || str(data.department)} />
              <Field label="Previous school" value={str(academic.previousSchool)} pending={!str(academic.previousSchool)} />
              <div className="sm:col-span-2">
                <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">Report cards / transcripts</dt>
                <dd className="mt-1"><DocsList files={transcriptFiles} /></dd>
              </div>
            </dl>
          </Section>

          <Section title="Agreements">
            <ul className="space-y-2 text-sm">
              {[
                { label: 'Code of Conduct', done: !!legal.codeOfConductAccepted },
                { label: 'Privacy Policy (POPIA)', done: !!legal.privacyPolicyAccepted },
                { label: 'Terms of Service', done: !!legal.termsAccepted },
              ].map((row) => (
                <li key={row.label} className="flex items-center gap-2">
                  {row.done
                    ? <CheckCircle2 size={15} className="shrink-0 text-[#16A34A]" />
                    : <Clock size={15} className="shrink-0 text-amber-600" />}
                  <span className={row.done ? 'font-medium text-[#0F172A]' : 'font-medium text-amber-700'}>
                    {row.label} — {row.done ? 'Accepted' : 'Not accepted'}
                  </span>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Payment">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Method" value={PAYMENT_METHOD_LABELS[str(payment.method)] || str(payment.method) || 'Tuition (PayFast / card)'} />
              <Field label="Plan" value={payment.plan === 'annual' ? 'Annual (12 months)' : 'Monthly'} />
              <Field label="Payer" value={str(payment.payerName)} />
              <Field label="Status" value={paymentStatusText} pending={paymentPending} />
              {payment.method === 'eft' && (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">Proof of payment</dt>
                  <dd className="mt-1"><DocsList files={eftFiles} /></dd>
                </div>
              )}
              {payment.method === 'scholarship' && (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">Scholarship documents</dt>
                  <dd className="mt-1"><DocsList files={scholarshipFiles} /></dd>
                </div>
              )}
            </dl>
          </Section>
        </div>

        {pendingItems.length > 0 ? (
          <PendingPanel
            items={pendingItems}
            note="Complete the profile items from the completion prompt on this dashboard. Tuition can be paid from the tuition card at the top of this page."
          />
        ) : (
          <PendingPanel
            tone="green"
            items={[]}
            note={payment.status === 'paid'
              ? 'Your registration is complete and tuition is paid. Live classes will appear on your timetable once scheduled.'
              : 'Your registration is complete. Admissions will confirm the next steps by email.'}
          />
        )}
      </div>
    </BentoCard>
  );
}

/* ────────────────────────────── Teacher application ────────────────────────────── */

function TeacherApplicationCard({ data }: { data: Record<string, any> }) {
  const identity = data.identity || {};
  const qualifications = data.qualifications || {};
  const professional = data.professional || {};
  const background = data.backgroundCheck || {};
  const payroll = data.payroll || {};
  const status = str(data.status) || 'pending';

  const idFiles = filesOf(identity.idDocuments);
  const addressFiles = filesOf(identity.addressDocuments);
  const degreeFiles = filesOf(qualifications.documents);
  const resumeFiles = filesOf(professional.documents);

  const pendingCore = teacherPendingItems({
    idNumber: str(identity.idNumberMasked),
    addressVerified: !!identity.addressProofVerified,
    teachingCertificate: str(qualifications.teachingCertificate),
    backgroundCheckConsent: !!background.consented,
    taxId: str(payroll.taxIdMasked),
    bankDetails: payroll.bankProvided ? 'provided' : '',
    uploadCounts: {
      teacherIdDoc: idFiles.length,
      addressDoc: addressFiles.length,
      teacherDegreeDocs: degreeFiles.length,
      teacherResume: resumeFiles.length,
    },
  });
  const percent = completenessPercent(9, pendingCore.length);
  const docsTotal = idFiles.length + addressFiles.length + degreeFiles.length + resumeFiles.length;

  const pill = status === 'approved'
    ? <StatusPill tone="green" text="Approved" />
    : status === 'rejected'
      ? <StatusPill tone="rose" text="Rejected" />
      : <StatusPill tone="amber" text="Under review" />;

  return (
    <BentoCard
      eyebrow="Registration"
      title="Teaching application"
      icon={<ClipboardList size={16} className="text-[var(--color-t4c-green)]" />}
      className="lg:col-span-4"
      action={pill}
    >
      <div className="space-y-4">
        <SummaryStrip items={[
          { label: 'Submitted', value: fmtDate(data.submittedAt || data.createdAt) },
          { label: 'Phase applied for', value: PHASE_LABELS[str(data.department)] || str(qualifications.teachingPhase) || '—' },
          { label: 'Documents', value: `${docsTotal} file${docsTotal === 1 ? '' : 's'}` },
          { label: 'Pending', value: pendingCore.length ? `${pendingCore.length} item${pendingCore.length === 1 ? '' : 's'}` : 'Complete' },
        ]} />
        <ProgressBar percent={percent} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Section title="Identity">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Full name" value={str(data.name)} />
              <Field label="Login email" value={str(data.email)} />
              <Field label="ID type" value={str(identity.idType) || 'National ID'} />
              <Field label="ID number (masked)" value={str(identity.idNumberMasked)} pending={!str(identity.idNumberMasked)} />
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">Photo ID document</dt>
                <dd className="mt-1"><DocsList files={idFiles} /></dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">Proof of address</dt>
                <dd className="mt-1">
                  {addressFiles.length > 0 || identity.addressProofVerified
                    ? <DocsList files={addressFiles} />
                    : <p className="text-sm font-medium text-amber-700">{NOT_YET}</p>}
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Qualifications">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Highest degree" value={str(qualifications.highestDegree)} pending={!str(qualifications.highestDegree)} />
              <Field label="Field of study" value={str(qualifications.degreeField)} pending={!str(qualifications.degreeField)} />
              <Field label="Teaching certificate" value={str(qualifications.teachingCertificate)} pending={!str(qualifications.teachingCertificate)} />
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">Degree / certificate scans</dt>
                <dd className="mt-1"><DocsList files={degreeFiles} /></dd>
              </div>
            </dl>
          </Section>

          <Section title="Professional & background">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Years of experience" value={str(professional.yearsExperience)} pending={!str(professional.yearsExperience)} />
              <Field label="Reference contact" value={str(professional.referenceContact)} pending={!str(professional.referenceContact)} />
              <Field
                label="Background check"
                value={background.consented ? `Consent given · ${str(background.status) || 'clearance pending'}` : NOT_YET}
                pending={!background.consented}
              />
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">Resume / CV</dt>
                <dd className="mt-1"><DocsList files={resumeFiles} /></dd>
              </div>
            </dl>
          </Section>

          <Section title="Payroll (first payout)">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Tax ID (masked)" value={str(payroll.taxIdMasked)} pending={!str(payroll.taxIdMasked)} />
              <Field label="Banking details" value={payroll.bankProvided ? 'Provided' : NOT_YET} pending={!payroll.bankProvided} />
            </dl>
            <p className="mt-2 text-[11px] leading-relaxed text-[#64748B]">
              Tax and banking details are only needed at your first payout — raw banking details are never stored in the app.
            </p>
          </Section>
        </div>

        {status === 'rejected' ? (
          <PendingPanel tone="rose" items={[]} note="This application was not approved. Please contact admissions@triple4c.com if you believe this is a mistake." />
        ) : pendingCore.length > 0 ? (
          <PendingPanel
            items={pendingCore}
            note="An administrator reviews every application. Anything still outstanding may be requested during review — verification items are needed before approval."
          />
        ) : (
          <PendingPanel
            tone="green"
            items={[]}
            note={status === 'approved'
              ? 'Your application is approved. You now have staff access to the teaching workspace.'
              : 'Your application is complete and awaiting administrator review. We will notify you once it has been assessed.'}
          />
        )}
      </div>
    </BentoCard>
  );
}

/* ────────────────────────────────── Card root ────────────────────────────────── */

/**
 * “What I submitted / what’s still pending” for the signed-in account's own
 * registration record(s): the learner profile (students/{uid}) and/or the
 * teaching application (teacher_applications/{uid}). Pending teacher
 * applicants land on the learner dashboard until their claim is granted,
 * so both records are always checked here. Renders nothing when the
 * account has no registration record (e.g. provisioned staff).
 */
export const RegistrationStatusCard: React.FC = () => {
  const { currentUser } = useAuth();
  const [student, setStudent] = useState<Record<string, any> | null>(null);
  const [teacher, setTeacher] = useState<Record<string, any> | null>(null);
  const [loaded, setLoaded] = useState(false);

  const uid = currentUser?.id;

  useEffect(() => {
    let cancelled = false;
    if (!uid) return;
    (async () => {
      try {
        const db = await getDb();
        const [studentSnap, teacherSnap] = await Promise.all([
          getDoc(doc(db, 'students', uid)),
          getDoc(doc(db, 'teacher_applications', uid)),
        ]);
        if (cancelled) return;
        if (studentSnap.exists()) setStudent(studentSnap.data() as Record<string, any>);
        if (teacherSnap.exists()) setTeacher(teacherSnap.data() as Record<string, any>);
      } catch {
        // A failed read hides the panel — never break the dashboard.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [uid]);

  if (!loaded || (!student && !teacher)) return null;

  return (
    <>
      {student && <LearnerRegistrationCard data={student} />}
      {teacher && <TeacherApplicationCard data={teacher} />}
    </>
  );
};
