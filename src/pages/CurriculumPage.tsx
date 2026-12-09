import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Sparkles, ArrowRight, Globe, Languages, MonitorPlay, ClipboardCheck } from 'lucide-react';
import { PageShell, SectionEyebrow, SectionHeading, Body, RevealStagger } from '../components/site/Section';

export function CurriculumPage() {
  useEffect(() => { document.title = 'Curriculum: Triple 4 Curriculum Online School'; }, []);
  return (
    <div className="w-full bg-[var(--color-canvas-soft)]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="rounded-[16px] bg-white border border-black/10 p-6 sm:p-8 lg:p-10">
          <SectionEyebrow>Academics</SectionEyebrow>
          <h1 className="mt-2 font-display text-[30px] sm:text-[42px] font-semibold tracking-tight leading-[0.95]">From first steps<br />to final Cambridge exams.</h1>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700 max-w-[60ch]">We follow the Cambridge curriculum from Grade R right through to final exams — structured, flexible online schooling across South Africa and around the globe.</p>
          <Link to="/admissions#docs" className="inline-flex mt-5 bg-[var(--color-t4c-black)] text-white px-5 py-2.5 min-h-11 rounded-full text-xs font-bold uppercase tracking-widest">Check eligibility</Link>
        </div>
      </div>

      <PageShell>
        {/* Timeline */}
        <RevealStagger>
          <div className="bg-white border border-black/10 rounded-[16px] p-6 sm:p-8">
            <SectionHeading className="text-[22px]">Grade progression</SectionHeading>
            <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { k:'Foundation', g:'Grade R-3', d:'Playful, sensory, movement' },
                { k:'Intermediate', g:'Grade 4-6', d:'Core mastery & inquiry' },
                { k:'Senior', g:'Grade 7-9', d:'Depth & subject choice' },
                { k:'FET', g:'Grade 10-12', d:'Cambridge IGCSE & Grade 12 finals' },
              ].map(s=>(
                <div key={s.k} className="border border-black/10 rounded-[12px] p-3 sm:p-4 text-center">
                  <p className="font-display font-bold text-sm sm:text-base text-[var(--color-t4c-green)] break-words">{s.k}</p>
                  <p className="text-[10px] sm:text-xs font-mono uppercase tracking-widest text-neutral-500">{s.g}</p>
                  <p className="text-xs text-neutral-600 mt-1">{s.d}</p>
                </div>
              ))}
            </div>
          </div>
        </RevealStagger>

        {/* Cambridge pathway, full-width editorial */}
        <RevealStagger>
          <div className="bg-white border border-black/10 rounded-[16px] p-6 sm:p-8">
            <SectionHeading className="text-[22px]">Complete online curriculum &amp; exam pathway</SectionHeading>
            <p className="mt-3 text-sm leading-relaxed text-neutral-700 max-w-[75ch]">World-class online schooling: structured, flexible education for students across South Africa and around the globe. Every stage covered — guided academic support from a child&apos;s first steps in foundational learning right through to their final school-leaving qualifications.</p>
            <div className="mt-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { icon: Globe, t:'Internationally recognised curriculum', d:'Full adherence to Cambridge syllabuses, expertly preparing learners for Cambridge IGCSE exams.' },
                { icon: Languages, t:'Core subjects & regional languages', d:'A well-rounded education combining essential core subjects with regional languages, including Afrikaans, Kiswahili, and isiZulu.' },
                { icon: MonitorPlay, t:'Live teaching & exam readiness', d:'Interactive live classes paired with comprehensive mock exams to build confidence before test day.' },
                { icon: ClipboardCheck, t:'Stress-free exam registration', d:'Step-by-step guidance to help families easily register at local exam centres.' },
                { icon: BookOpen, t:'Required subjects', d:'All required subjects per phase, taught live.' },
                { icon: Sparkles, t:'Live + recorded', d:'Daily synchronized lessons plus recordings for review.' },
              ].map(c=>(
                <div key={c.t} className="border border-black/10 rounded-[12px] p-4 flex gap-3"><c.icon size={16} className="shrink-0 text-[var(--color-t4c-green)] mt-0.5" /><div><p className="text-sm font-semibold">{c.t}</p><p className="text-xs text-neutral-600">{c.d}</p></div></div>
              ))}
            </div>
          </div>
        </RevealStagger>

        {/* Grade R-3 bento */}
        <RevealStagger>
          <SectionHeading className="text-[22px]">How we cater to Grade R-3 online</SectionHeading>
          <Body className="mt-2">Our youngest learners cannot sit for hours, lessons are highly active, sensory, and playful while keeping screen fatigue minimal.</Body>
          <div className="mt-5 grid sm:grid-cols-3 gap-4">
            {[
              { t:'Play-based', d:'Songs, physical props, and interactive digital tools keep learners moving.' },
              { t:'Movement', d:'Teachers design for standing, doing, and discovering, not passive watching.' },
              { t:'Discovery', d:'Short, varied segments protect attention and build joy in learning.' },
            ].map(c=>(
              <div key={c.t} className="bg-white border border-black/10 rounded-[16px] p-6"><h3 className="font-semibold text-sm">{c.t}</h3><p className="mt-1 text-xs leading-relaxed text-neutral-600">{c.d}</p></div>
            ))}
          </div>
        </RevealStagger>

        {/* FET & Cambridge finals, single zig-zag isolated */}
        <RevealStagger>
          <div className="grid lg:grid-cols-2 gap-6 items-center">
            <div className="bg-[var(--color-t4c-green)] text-white rounded-[16px] p-6 sm:p-8 lg:p-10">
              <SectionHeading className="text-[22px] !text-white">FET &amp; Cambridge final exams</SectionHeading>
              <p className="mt-3 text-sm leading-relaxed text-white/90">Will my child be ready for their final exams at the end of Grade 12? <strong>Yes.</strong> Our FET phase (Grades 10-12) follows Cambridge syllabuses with structured study, practical tasks, and comprehensive mock exams — so learners sit their Cambridge International final examinations at local exam centres with confidence.</p>
              <Link to="/admissions#fees" className="inline-flex mt-4 bg-[var(--color-t4c-yellow)] text-[var(--color-t4c-black)] px-5 py-2.5 min-h-11 rounded-full text-xs font-bold uppercase tracking-widest">See FET fees</Link>
            </div>
            <div className="bg-white border border-black/10 rounded-[16px] p-6 sm:p-8">
              <p className="text-xs font-mono uppercase tracking-widest text-neutral-500">FET at a glance</p>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-neutral-700">
                <li className="flex gap-2"><span className="text-[var(--color-t4c-green)]">·</span>All required subjects + exam preparation</li>
                <li className="flex gap-2"><span className="text-[var(--color-t4c-green)]">·</span>Cambridge IGCSE preparation in the FET years</li>
                <li className="flex gap-2"><span className="text-[var(--color-t4c-green)]">·</span>Comprehensive mock exams before test day</li>
                <li className="flex gap-2"><span className="text-[var(--color-t4c-green)]">·</span>Step-by-step registration at local exam centres</li>
              </ul>
            </div>
          </div>
        </RevealStagger>

        <RevealStagger>
          <div className="bg-white border border-black/10 rounded-[16px] p-6 sm:p-8">
            <h3 className="font-semibold">Curriculum FAQs</h3>
            <div className="mt-3 divide-y divide-black/10">
              {[
                ['Are Cambridge qualifications recognised internationally?','Cambridge qualifications are recognised by universities and employers worldwide, and our pathway prepares learners for Cambridge IGCSE and final Grade 12 examinations.'],
                ['Which curriculum do you follow?','We follow the Cambridge curriculum from Grade R through to final exams, with core subjects and regional languages including Afrikaans, Kiswahili and isiZulu.'],
                ['What subjects are offered?','All required subjects per phase, see Admissions for fees & features.'],
              ].map(([q,a])=>(
                <details key={q} className="py-3 group"><summary className="list-none flex justify-between gap-4 cursor-pointer text-sm font-medium">{q}<ArrowRight size={14} className="shrink-0 group-open:rotate-90 transition-transform text-[var(--color-t4c-green)]" /></summary><p className="mt-1 text-sm text-neutral-600">{a}</p></details>
              ))}
            </div>
            <Link to="/faq" className="inline-flex mt-4 text-xs font-bold uppercase tracking-widest underline decoration-[var(--color-t4c-yellow)] decoration-2 underline-offset-4">All FAQs →</Link>
          </div>
        </RevealStagger>
      </PageShell>
    </div>
  );
}
