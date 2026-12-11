# Triple 4 Curriculum — Teacher Prospectus 2027

A 12-page A4 prospectus for prospective teachers. Print-ready PDF plus
per-page PNG previews in `_export/`; editable source is
`prospectus.html` (self-contained with local assets, zero external
requests).

**Cover concept (new):** cream editorial masthead — solid/hollow Anton
display ("TEACH. / LIVE. / INSPIRE."), crest top-left, three-photo strip
along the foot. Deliberately different from the green-led flyers, the
duotone posters and the aurora social kit.

## Contents

| Page | Section |
|---|---|
| 01 | Cover |
| 02 | Start here: contents and at-a-glance stats |
| 03 | 1.1 Educational philosophy: the 4-4-4 rhythm, screen fatigue, sport/hobbies/rest, skills Fridays |
| 04 | 1.2 Phase breakdown: Foundation R–3, Intermediate 4–6, Senior 7–9, FET 10–12 (Cambridge IGCSE to Grade 12 finals), languages and assessment |
| 05 | 1.3 A day at Triple 4C: timetable rhythm, live delivery, recorded catch-ups, assessments, tech requirements |
| 06 | 1.4 Admissions and fees: enrolment steps, real tuition table, registration/exam-fee fine print, Christmas special |
| 07 | Section 2 divider: Teach at Triple 4C |
| 08 | 2.1 Apply in six steps (1–3) with a real screenshot of `/onboarding` step 1 |
| 09 | 2.2 Documents and qualifications (steps 4–6) with a real screenshot of the identity/upload step, plus what happens after submission |
| 10 | 2.3 Registering your own children: dashboard "My children" card, each child's own login, multiple children, switching accounts, per-child tuition |
| 11 | 2.4 Delivering your first lesson: booking a slot in Classes & Meet with a Google Meet link, and publishing material in Authoring (unlisted video, notes, checkpoint quiz) |
| 12 | First-term checklist, QR and contacts |

## Screenshots

Captured from the production build via Playwright (Edge) by driving the
real onboarding wizard (`assets/screenshots/`): step 1 role choice,
step 2 phase, step 3 account (demo values only), step 4 identity and
uploads, step 5 qualifications, step 6 professional/payroll, login and
admissions pages. Post-login pages (dashboard, Register a Child,
Classes & Meet, Authoring) require a real teacher account, so those
journeys are taught as numbered steps verified against the source
components (`LecturerSchedule.tsx`, `LecturerAuthoring.tsx`,
`RegisterChildPage.tsx`, `ChildrenManagerCard.tsx`) rather than
illustrated with fabricated screens.

## Fact check

Every claim traces to triple4c.com content as built today:
4-4-4 model and 16-learner cap (HomePage, HowItWorks), Cambridge
curriculum Grade R to final exams with IGCSE preparation, mock exams,
Afrikaans/Kiswahili/isiZulu and exam-centre registration guidance
(CurriculumPage), recorded lessons and termly reports, tech
requirements (ClassroomPage FAQ), tuition R 1 500 / R 2 500 / R 3 500 /
R 4 500 per month (`PricingTable.tsx`), Term 1 starting 11 January 2027
(`src/lib/term.ts`), Christmas special 10% off with CHRISTMAS10 until
26 Dec 2026 (HomePage band + flyer v6), WhatsApp +27 71 000 8159
(Contact page). AS/A-Level is **not** claimed anywhere on the site, so
the prospectus does not claim it either; FET is presented as Cambridge
IGCSE preparation through to Grade 12 final examinations, as published.

## Re-rendering

```js
// Playwright (Edge channel), from the repo root
await page.goto('file:///.../print/teacher-prospectus/prospectus.html');
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: '_export/t4c-teacher-prospectus-2027.pdf',
  format: 'A4', printBackground: true, preferCSSPageSize: true });
// per-page PNGs: element screenshots of each .page
```

Brand tokens: Brunswick Green `#0B3B2B`, Antique Gold `#E2B026`,
Obsidian `#1A1C1E`, Chalk `#FAF9F5`; Anton display, Archivo support,
Inter body, Georgia italic accents. Photography is the school's
supplied set; learner photos follow the same guardian-consent rule as
the rest of the print kit.
