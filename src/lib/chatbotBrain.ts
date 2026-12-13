/**
 * Conversational brain for the T4C website chatbot.
 *
 * Pure, dependency-free and testable: `replyTo(query, history, memory)` returns
 * an answer plus the updated memory, so the widget can carry context across
 * turns (last topic, last phase, the visitor's name) and never repeats the
 * same dead-end fallback.
 *
 * Grounded in what the website actually says (Admissions, FAQ, How It Works,
 * Contact, Curriculum, Privacy, Terms and the current fee schedule). It does
 * not invent policy; account-specific questions are routed to a human.
 */
import { FEE_TIERS, feeTier, tierFeeRange, type PhaseKey } from '../data/fees';

export interface ChatLink {
  to: string;
  label: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatMemory {
  lastTopic?: string;
  lastPhase?: PhaseKey;
  name?: string;
  awaiting?: 'fees-phase' | null;
  turns: number;
}

export interface ChatReply {
  text: string;
  link?: ChatLink;
  suggestions?: string[];
  action?: 'reset';
}

export function emptyMemory(): ChatMemory {
  return { turns: 0 };
}

// ── Phases & grades ──────────────────────────────────────────────────────────

const PHASE_META: Record<PhaseKey, { names: string[]; grades: number[] }> = {
  foundation: { names: ['foundation', 'reception', 'primary'], grades: [0, 1, 2, 3] },
  intermediate: { names: ['intermediate'], grades: [4, 5, 6] },
  senior: { names: ['senior', 'high school'], grades: [7, 8, 9] },
  fet: { names: ['fet', 'further education', 'matric', 'high school'], grades: [10, 11, 12] },
};

function detectPhase(lower: string): PhaseKey | undefined {
  const gradeMatch = lower.match(/\bgrade\s*(r|rr|0|1|2|3|4|5|6|7|8|9|10|11|12)\b/);
  if (gradeMatch) {
    const raw = gradeMatch[1];
    const n = raw === 'r' || raw === 'rr' ? 0 : Number(raw);
    for (const key of Object.keys(PHASE_META) as PhaseKey[]) {
      if (PHASE_META[key].grades.includes(n)) return key;
    }
  }
  if (/\bgr\s*(r|0|1|2|3)\b/.test(lower)) return 'foundation';
  for (const key of Object.keys(PHASE_META) as PhaseKey[]) {
    if (PHASE_META[key].names.some((n) => new RegExp(`\\b${n}\\b`).test(lower))) return key;
  }
  return undefined;
}

// ── Matching helpers ────────────────────────────────────────────────────────

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function containsTerm(haystack: string, term: string): boolean {
  if (term.includes(' ')) return haystack.includes(term);
  return new RegExp(`\\b${escapeRe(term)}\\b`).test(haystack);
}

function scoreTerms(lower: string, terms: string[]): number {
  let score = 0;
  for (const term of terms) {
    if (!containsTerm(lower, term)) continue;
    score += term.includes(' ') ? 3 : 1;
  }
  return score;
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

const FOLLOW_UP_START =
  /^(and|also|what about|how about|more|tell me more|continue|go on|why|how so|really|ok|okay|yes|yeah|sure|please|then|it|that|those|they|them|this)\b/;

// ── Answer builders ─────────────────────────────────────────────────────────

interface Ctx {
  lower: string;
  memory: ChatMemory;
  phase?: PhaseKey;
}

const FEE_NOTE =
  'Monthly or annual, paid in ZAR, USD or GBP at the payment-date exchange rate. The annual registration & application fee applies separately, and Cambridge exam fees are excluded.';

function feeLine(tierKey: PhaseKey): string {
  const t = feeTier(tierKey);
  return `${t.label} (${t.grades}): ${tierFeeRange(t, 'ZAR')} · ${tierFeeRange(t, 'USD')} · ${tierFeeRange(t, 'GBP')} per month`;
}

function feeAnswer(ctx: Ctx): ChatReply {
  const phase = ctx.phase ?? ctx.memory.lastPhase;
  if (phase) {
    const t = feeTier(phase);
    return {
      text: `${t.label} (${t.grades}) tuition is ${tierFeeRange(t, 'ZAR')} per month, or ${tierFeeRange(t, 'USD')} / ${tierFeeRange(t, 'GBP')}.\n${FEE_NOTE}`,
      link: { to: '/admissions#fees', label: 'Full fee table' },
      suggestions: ['What documents do I need?', 'How do I apply?', 'Are exam fees included?'],
    };
  }
  return {
    text: `Here is our monthly tuition:\n${FEE_TIERS.map((t) => `• ${feeLine(t.key)}`).join('\n')}\n${FEE_NOTE}\nWhich grade is your child in? I'll narrow it to the exact phase.`,
    link: { to: '/admissions#fees', label: 'Full fee table' },
    suggestions: ['Foundation fees', 'Senior Phase fees', 'How do I apply?'],
  };
}

function phaseAnswer(ctx: Ctx): ChatReply {
  const focus = ctx.phase ? feeTier(ctx.phase) : undefined;
  return {
    text: `${focus ? `${focus.label} covers ${focus.grades}. ` : ''}We cover four phases, Cambridge-aligned from Grade R to final exams:\n• Foundation Phase - Grade R-3\n• Intermediate Phase - Grade 4-6\n• Senior Phase - Grade 7-9\n• FET Phase - Grade 10-12\nWhich grade is your child in? I can share the fee, subjects and what to expect.`,
    link: { to: '/curriculum', label: 'See the curriculum' },
    suggestions: focus
      ? [`${focus.label} fees`, 'What is the 4-4-4 model?', 'How do I apply?']
      : ['Fees for Grade 5', 'What is the 4-4-4 model?', 'Do you follow Cambridge?'],
  };
}

const SITE_HELP: ChatReply = {
  text: `I'm the T4C website assistant - ask me anything about the school in your own words. I can help with:\n• Fees & payment\n• Applying, registration & documents\n• Phases, grades & the Cambridge curriculum\n• The 4-4-4 model, schedule & class size\n• Teachers, exam prep & homework\n• Login, passwords & multiple children\n• Privacy, terms or contacting the school\nI keep the context of our conversation, so you can say "and for Grade 5?" after asking about fees.`,
  suggestions: ['What are the fees?', 'How do I apply?', 'I forgot my password', 'What is the 4-4-4 model?'],
};

// ── Topics ─────────────────────────────────────────────────────────────────

interface Topic {
  id: string;
  terms: string[];
  answer: (ctx: Ctx) => ChatReply;
}

const TOPICS: Topic[] = [
  {
    id: 'fees',
    terms: ['fee', 'fees', 'price', 'pricing', 'cost', 'costs', 'tuition', 'how much', 'pay', 'payment', 'payments', 'expensive', 'afford', 'monthly', 'per month', 'annual', 'zar', 'usd', 'gbp', 'rand', 'dollar', 'pounds', 'invoice'],
    answer: feeAnswer,
  },
  {
    id: 'children',
    terms: ['child', 'children', 'kid', 'kids', 'sibling', 'siblings', 'second child', 'another child', 'add child', 'register child', 'multiple children', 'two children', 'parent account', 'guardian'],
    answer: () => ({
      text: `Each child gets their own login - that's how they join their own live classes. As a parent/guardian you can manage them all: your dashboard lists every child and lets you switch between accounts with one tap. Add another child from the Register Child page at any time.`,
      link: { to: '/register-child', label: 'Register another child' },
      suggestions: ['How do I register my child?', 'I forgot my password', 'What are the fees?'],
    }),
  },
  {
    id: 'apply',
    terms: ['apply', 'application', 'applications', 'register', 'registration', 'enrol', 'enroll', 'enrolment', 'enrollment', 'join', 'sign up', 'signup', 'admission', 'admissions', 'onboarding', 'intake', 'start school', 'come to the school'],
    answer: () => ({
      text: `To join T4C:\n1. Go to Start Application and create your account.\n2. Choose Online School or Homeschool support and complete the form.\n3. Upload the documents (learner ID/passport, birth certificate, latest school report or homeschool letter; parent ID and proof of residence).\n4. Admissions verifies everything, confirms placement and invoices tuition.\nYou can also email admissions@triple4c.com or WhatsApp +44 757-7924-174.`,
      link: { to: '/onboarding', label: 'Start application' },
      suggestions: ['What documents do I need?', 'What are the fees?', 'Can I register two children?'],
    }),
  },
  {
    id: 'documents',
    terms: ['document', 'documents', 'docs', 'requirements', 'required', 'need to submit', 'birth certificate', 'id', 'passport', 'proof of residence', 'report card', 'school report', 'upload', 'certified'],
    answer: () => ({
      text: `Documents for admission:\n• Learner: ID photo or passport, birth certificate, most recent school report (or a homeschool letter explaining subjects & curriculum).\n• Parent/guardian: certified ID or passport, proof of residence.\nUpload them during the application - our team verifies every record before confirming your place. You can re-upload or replace a document later from your dashboard.`,
      link: { to: '/admissions#docs', label: 'Admission requirements' },
      suggestions: ['How do I apply?', 'What are the fees?', 'My application is incomplete'],
    }),
  },
  {
    id: 'phases',
    terms: ['phase', 'phases', 'grades', 'grade', 'ages', 'age', 'foundation', 'intermediate', 'senior', 'fet', 'primary', 'high school', 'matric', 'reception'],
    answer: phaseAnswer,
  },
  {
    id: 'curriculum',
    terms: ['curriculum', 'cambridge', 'syllabus', 'syllabi', 'subjects', 'subject', 'igcse', 'modules', 'course', 'courses', 'what do you teach', 'qualification'],
    answer: () => ({
      text: `We follow the Cambridge curriculum from Grade R through to final exams: live lessons in all required subjects, core subjects plus regional languages, and mock exams before test day. FET learners (Grades 10-12) get step-by-step guidance to register at local exam centres for the final examinations.`,
      link: { to: '/curriculum', label: 'Explore the curriculum' },
      suggestions: ['Which grades do you cover?', 'Are final exams included?', 'What are the fees?'],
    }),
  },
  {
    id: 'schedule',
    terms: ['schedule', 'timetable', 'hours', 'hour', 'time', 'times', 'day', 'days', 'week', 'when do classes', 'start time', 'finish', 'lesson', 'lessons', '4 hours', 'four hours', '4 day', 'four day', 'morning'],
    answer: () => ({
      text: `The school day runs 08:00-12:15 (South African time), Monday to Thursday:\n• 08:00-09:00 Lesson 1\n• 09:00-10:00 Lesson 2\n• 10:00-10:15 Break\n• 10:15-11:15 Lesson 3\n• 11:15-12:15 Lesson 4\nFriday is for apprenticeship and targeted homework. That's 4 lessons a day, 4 hours, 4 days a week - recordings are available if you miss one.`,
      link: { to: '/how-it-works', label: 'How the day works' },
      suggestions: ['Why only 4 days?', 'How many learners per class?', 'Is there homework?'],
    }),
  },
  {
    id: 'classsize',
    terms: ['16', 'class size', 'students per class', 'learners per class', 'cap', 'capped', 'how many students', 'how many kids', 'how many learners', 'small class'],
    answer: () => ({
      text: `Classes are capped at 16 learners. Teachers know every child by name, call on everyone, and no one hides behind mute. The cap is enforced at enrollment and timetabling, so no class ever exceeds 16.`,
      link: { to: '/how-it-works', label: 'Why 16?' },
      suggestions: ['What are the fees?', 'How many lessons a day?', 'Who are the teachers?'],
    }),
  },
  {
    id: 'teachers',
    terms: ['teacher', 'teachers', 'lecturer', 'lecturers', 'staff', 'educator', 'educators', 'certified', 'qualified', 'who teaches', 'teaching staff'],
    answer: () => ({
      text: `Every lesson is led live by a certified teacher - our teachers come from around the world. Each class has at most 16 learners, 4 lessons a day, with the 5th day for preparation and upskilling. Parents only help little ones log in; after that it's fully teacher-led.`,
      link: { to: '/how-it-works', label: 'Class environment & support' },
      suggestions: ['Are lessons live?', 'How many learners per class?', 'Do you hire teachers?'],
    }),
  },
  {
    id: 'online',
    terms: ['online', 'location', 'located', 'where are you', 'based', 'office', 'offices', 'south africa', 'international', 'worldwide', 'remote', 'homeschool', 'home school', 'from home', 'campus'],
    answer: () => ({
      text: `T4C is 100% online - learners join live classes from anywhere in the world. We have offices in Johannesburg, South Africa (178 Daisy Street, Sandton) and London, UK (82 High Road, Tottenham N15 6JU). There are two enrollment routes: Online School and Homeschool support.`,
      link: { to: '/contact', label: 'Contact & offices' },
      suggestions: ['What are the fees?', 'What is the difference between online school and homeschool?', 'How do I apply?'],
    }),
  },
  {
    id: 'contact',
    terms: ['contact', 'phone', 'call', 'whatsapp', 'email', 'mail', 'address', 'speak to', 'human', 'reach you', 'support', 'opening hours', 'hours of support', 'weekend', 'reply'],
    answer: () => ({
      text: `Reach the team:\n• Email: info@triple4c.com (general), admissions@triple4c.com (admissions), support@triple4c.com (help)\n• Phone / WhatsApp: +27 (0) 71 000 8159, international WhatsApp +44 757-7924-174, landline 011 884 2919\n• South Africa: 178 Daisy Street, Sandton, Johannesburg\n• UK: 82 High Road, Tottenham, London N15 6JU\nReplies within one school day (Mon-Thu around lessons, Friday full support).`,
      link: { to: '/contact', label: 'Contact page' },
      suggestions: ['Do you reply on weekends?', 'I need help logging in', 'What are the fees?'],
    }),
  },
  {
    id: 'login',
    terms: ['login', 'log in', 'sign in', 'signin', 'password', 'forgot', 'reset', 'account', 'locked out', 'cannot access', 'my dashboard'],
    answer: () => ({
      text: `Sign in at the login page with your email + password, or Continue with Google. If you forgot your password, use "Forgot password" - the reset email comes from noreply@triple4c.com (check spam too). If you registered with Google, use the Google button instead. New learner? Start at the application page. Still stuck: support@triple4c.com.`,
      link: { to: '/login', label: 'Go to login' },
      suggestions: ['How do I register my child?', 'Can I add a second child?', 'Contact the school'],
    }),
  },
  {
    id: 'exams',
    terms: ['exam', 'exams', 'examination', 'examinations', 'mock', 'mocks', 'final exams', 'exam fees', 'certificate', 'certification'],
    answer: () => ({
      text: `FET (Grades 10-12) follows the Cambridge pathway with mock exams and step-by-step guidance to register at local exam centres for the finals. Final exam fees - including Cambridge International Grade 12 - and the yearly Cambridge registration are not included in tuition; they're invoiced separately.`,
      link: { to: '/curriculum', label: 'Curriculum & exams' },
      suggestions: ['Are exam fees included?', 'What are the fees?', 'Do you follow Cambridge?'],
    }),
  },
  {
    id: 'homework',
    terms: ['homework', 'assignment', 'assignments', 'study at home', 'extra work'],
    answer: () => ({
      text: `Yes - targeted, manageable homework alongside the 4 live lessons, plus Friday for apprenticeship and independent study. It keeps learners on track for Cambridge exam readiness without busywork.`,
      link: { to: '/how-it-works', label: 'How the week works' },
      suggestions: ['What is the daily schedule?', 'Are lessons recorded?', 'How many learners per class?'],
    }),
  },
  {
    id: 'parents',
    terms: ['parent', 'parents', 'guardian', 'guardians', 'mom', 'mum', 'dad', 'mother', 'father', 'what do parents do'],
    answer: () => ({
      text: `T4C is fully teacher-led. Parents help Foundation learners log in, then step back - teachers run every lesson. You still get termly progress reports, and your dashboard covers registration, documents and tuition for each child.`,
      link: { to: '/how-it-works', label: 'Parent role' },
      suggestions: ['Can I manage multiple children?', 'What are the fees?', 'How do reports work?'],
    }),
  },
  {
    id: 'privacy',
    terms: ['privacy', 'popia', 'data', 'personal information', 'terms', 'policy', 'refund', 'refunds', 'legal', 'gdpr', 'cookies', 'consent'],
    answer: () => ({
      text: `We're POPIA-compliant: personal data is used for teaching and administration, never sold, and documents are stored privately. The full details are in the Privacy Policy and Terms of Service. Data questions: info@triple4c.com.`,
      link: { to: '/privacy', label: 'Privacy policy' },
      suggestions: ['Who can see my documents?', 'What are the fees?', 'Contact the school'],
    }),
  },
  {
    id: 'christmas',
    terms: ['christmas', 'discount', 'special', 'offer', 'promo', 'promotion', 'coupon', 'black friday', 'deal', 'code'],
    answer: () => ({
      text: `🎄 The Christmas special is 10% off when you apply with code CHRISTMAS10 - valid until 26 December 2026. It applies on top of a school that's already fully online: 16-cap live classes and the Cambridge pathway from Grade R to finals.`,
      link: { to: '/admissions', label: 'Apply with the code' },
      suggestions: ['What are the fees?', 'How do I apply?', 'What documents do I need?'],
    }),
  },
  {
    id: 'teacherjob',
    terms: ['job', 'jobs', 'career', 'careers', 'vacancy', 'vacancies', 'hiring', 'teach at', 'become a teacher', 'work for', 'employment'],
    answer: () => ({
      text: `We hire certified teachers from around the world. Apply through the teacher route in the application flow and upload your ID, address proof, qualifications and CV. Background clearance can follow later, and every application is reviewed by our team. Questions: info@triple4c.com.`,
      link: { to: '/onboarding', label: 'Teacher application' },
      suggestions: ['What documents do teachers need?', 'Contact the school', 'What are the fees?'],
    }),
  },
  {
    id: 'recordings',
    terms: ['recording', 'recordings', 'recorded', 'miss a lesson', 'missed', 'absent', 'catch up', 'replay', 'live'],
    answer: () => ({
      text: `All 4 daily lessons are 100% live with a certified teacher on camera - and recordings are provided for review, so missing a lesson means catching up without pressure. Recordings live in your classroom dashboard.`,
      link: { to: '/how-it-works', label: 'Live lessons & recordings' },
      suggestions: ['What is the daily schedule?', 'Are lessons live?', 'What are the fees?'],
    }),
  },
  {
    id: 'about',
    terms: ['about', 'who are you', 'what is t4c', 'what is triple 4', 'triple 4', 'triple four', 'mission', 'vision', 'your company', 'the school'],
    answer: () => ({
      text: `Triple 4 Curriculum (T4C) is an international online school built on the 4-4-4 model: 4 days a week, 4 hours a day, 4 lessons, max 16 learners. We follow Cambridge from Grade R to final exams with live certified teachers, and we offer both full Online School and Homeschool support.`,
      link: { to: '/about', label: 'About T4C' },
      suggestions: ['What is the 4-4-4 model?', 'What are the fees?', 'Which grades do you cover?'],
    }),
  },
  {
    id: 'model444',
    terms: ['4-4-4', '444', 'four four four', '4 days', '4 hours', '4 lessons', 'why 4', 'the model'],
    answer: () => ({
      text: `The 4-4-4 model is the heart of T4C:\n• 4 days a week - Monday to Thursday live, Friday for prep and apprenticeship\n• 4 hours a day - 08:00-12:15, peak focus without overload\n• 4 lessons - shorter sessions protect attention and retention\n• 16 learners max - individual attention in every class\nIt's designed around wellbeing and efficient, high-impact instruction.`,
      link: { to: '/how-it-works', label: 'How it works' },
      suggestions: ['What is the daily schedule?', 'Why cap at 16?', 'What are the fees?'],
    }),
  },
  {
    id: 'techsupport',
    terms: ['not working', 'broken', 'error', 'bug', 'problem', 'issue', "can't", 'cannot', 'trouble', 'stuck', 'incomplete', 'application incomplete'],
    answer: () => ({
      text: `Sorry you're stuck. Tell me the page and what you expected to happen and I'll explain how it should work - or reach a human directly: support@triple4c.com, WhatsApp +27 (0) 71 000 8159. If your application is incomplete, sign in to your dashboard: it lists exactly what's still outstanding and lets you re-upload documents.`,
      link: { to: '/contact', label: 'Contact support' },
      suggestions: ['My application is incomplete', 'I forgot my password', 'How do I re-upload documents?'],
    }),
  },
  {
    id: 'academic-help',
    terms: ['quiz', 'practice quiz', 'test me', 'theorem', 'solve', 'equation', 'tutor me', 'quiz me', 'explain raft', 'popia questions'],
    answer: () => ({
      text: `I'm the school website assistant, so I can't tutor a subject here - but inside the classroom your AI Tutor can explain concepts and generate practice quizzes, and your teacher is available during live lessons. For anything about the school (fees, admissions, schedule, login) I'm happy to help.`,
      suggestions: ['What is the daily schedule?', 'What are the fees?', 'Contact the school'],
    }),
  },
];

// ── Main entry point ────────────────────────────────────────────────────────

const GREETING_WORDS = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening', 'howzit', 'hola', 'yo'];
const THANKS_RE = /\b(thanks|thank you|thx|appreciate it)\b/;
const BYE_RE = /\b(bye|goodbye|see you|cheers|later)\b/;
const RESET_RE = /\b(forget|start over|new chat|clear chat|reset conversation|restart)\b/;

function suggestionsAfter(id: string | undefined): string[] {
  switch (id) {
    case 'fees': return ['What documents do I need?', 'How do I apply?', 'Are exam fees included?'];
    case 'apply': return ['What documents do I need?', 'What are the fees?', 'Can I register two children?'];
    default: return ['What are the fees?', 'How do I apply?', 'What is the 4-4-4 model?', 'Contact the school'];
  }
}

/**
 * Answer one visitor message using the conversation history and memory.
 * `history` is the conversation so far (oldest first, excluding this query).
 */
export function replyTo(query: string, history: ChatTurn[], memory: ChatMemory): { reply: ChatReply; memory: ChatMemory } {
  const text = query.trim().replace(/\s+/g, ' ');
  const lower = text.toLowerCase();
  const next: ChatMemory = { ...memory, turns: memory.turns + 1 };
  const userTurns = history.filter((t) => t.role === 'user').length;
  const phase = detectPhase(lower);
  if (phase) next.lastPhase = phase;

  // Name capture: "my name is X" / "call me X".
  const nameMatch = text.match(/\b(?:my name is|call me|i am|i'm)\s+([A-Za-z][A-Za-z'-]{1,24})\b/i);
  const NOT_A_NAME = ['the', 'a', 'an', 'not', 'sorry', 'looking', 'trying', 'interested', 'from', 'here', 'new', 'wondering', 'curious', 'in', 'on', 'at', 'just', 'still', 'very', 'so', 'your', 'confused', 'stuck'];
  if (nameMatch && !NOT_A_NAME.includes(nameMatch[1].toLowerCase())) {
    next.name = nameMatch[1][0].toUpperCase() + nameMatch[1].slice(1).toLowerCase();
  }

  // Explicit reset request.
  if (RESET_RE.test(lower) && words(lower).length <= 6) {
    return {
      reply: {
        text: "Fresh start - I've cleared our conversation. What would you like to know about T4C?",
        suggestions: SITE_HELP.suggestions,
        action: 'reset',
      },
      memory: next,
    };
  }

  // Score the knowledge topics.
  let best: Topic | undefined;
  let bestScore = 0;
  for (const topic of TOPICS) {
    const score = scoreTerms(lower, topic.terms);
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }

  // Naming a grade/phase right after a fee question is still a fee question.
  if (best?.id === 'phases' && phase && (memory.lastTopic === 'fees' || memory.awaiting === 'fees-phase')) {
    best = TOPICS.find((t) => t.id === 'fees');
  }

  // Follow-ups without their own keywords reuse the previous topic.
  const isFollowUp =
    FOLLOW_UP_START.test(lower) ||
    words(lower).length <= 3 ||
    /^(it|that|those|they|them)\b/.test(lower);
  if (!best && memory.lastTopic && isFollowUp) {
    best = TOPICS.find((t) => t.id === memory.lastTopic);
  }

  // "yes/please" while we asked which grade → ask again with the list.
  if (next.awaiting === 'fees-phase' && !phase && /^(yes|yeah|ok|okay|sure|please|which|what)\b/.test(lower) && !best) {
    return {
      reply: {
        text: `Happy to narrow it down - which grade is your child in (R-12)? You'll find all four ranges on the fee table too.`,
        link: { to: '/admissions#fees', label: 'Full fee table' },
        suggestions: ['Grade 2 fees', 'Grade 8 fees', 'Grade 11 fees'],
      },
      memory: next,
    };
  }

  if (best) {
    next.lastTopic = best.id;
    next.awaiting = best.id === 'fees' && !phase && !memory.lastPhase ? 'fees-phase' : null;
    const reply = best.answer({ lower, memory: next, phase });
    return { reply, memory: next };
  }

  // Small talk / meta questions when nothing on the site matched.
  const wc = words(lower).length;
  if (!best && nameMatch) {
    return {
      reply: {
        text: `Nice to meet you, ${next.name}! What can I help you with - fees, admissions, the curriculum, classes or your account?`,
        suggestions: SITE_HELP.suggestions,
      },
      memory: next,
    };
  }
  if (GREETING_WORDS.some((g) => lower === g || lower.startsWith(`${g} `) || lower.startsWith(`${g},`)) && wc <= 5) {
    const who = next.name ? next.name : undefined;
    return {
      reply: {
        text: `${who ? `Hi ${who}` : 'Hi there'}! 👋 I'm the T4C website assistant. Ask me anything about the school - fees, admissions, curriculum, classes or your account - and I'll remember the context as we chat.`,
        suggestions: SITE_HELP.suggestions,
      },
      memory: next,
    };
  }
  if (/how are you|how's it going|how are things/.test(lower)) {
    return {
      reply: {
        text: "I'm running well, thanks for asking - ready to help. What would you like to know about T4C?",
        suggestions: SITE_HELP.suggestions,
      },
      memory: next,
    };
  }
  if (THANKS_RE.test(lower) && wc <= 6) {
    return {
      reply: {
        text: "You're welcome! Anything else - fees, admissions, documents or your account?",
        suggestions: suggestionsAfter(next.lastTopic),
      },
      memory: next,
    };
  }
  if (BYE_RE.test(lower) && wc <= 5) {
    return {
      reply: { text: 'Goodbye for now - come back anytime, and good luck with the journey! 👋' },
      memory: next,
    };
  }
  if (/\b(who are you|what are you|your name|are you human|are you real|made you)\b/.test(lower)) {
    return {
      reply: {
        text: "I'm the T4C website assistant - an AI here to explain the school and help you navigate the site. For a human, admissions@triple4c.com or WhatsApp +27 (0) 71 000 8159 will reach the team.",
        link: { to: '/contact', label: 'Contact the team' },
        suggestions: SITE_HELP.suggestions,
      },
      memory: next,
    };
  }
  if (/\b(help|what can you do|what else can you|menu|topics|options)\b/.test(lower)) {
    return { reply: SITE_HELP, memory: next };
  }

  // Dead-end fallback: be honest, offer the map, point to a human.
  return {
    reply: {
      text: `I want to get this right${next.name ? `, ${next.name}` : ''} - I couldn't match that to anything on the T4C website${userTurns > 1 ? ' yet' : ''}. I can help with fees, admissions & documents, the Cambridge curriculum, phases & grades, the 4-4-4 schedule, teachers, login help, multiple children, exams, privacy or contact details. If it's about your specific account or application, admissions@triple4c.com or WhatsApp +27 71 000 8159 will reach a human.`,
      link: { to: '/contact', label: 'Contact the school' },
      suggestions: SITE_HELP.suggestions,
    },
    memory: next,
  };
}
