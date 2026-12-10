# Triple 4 Curriculum — Rebrand 2027 social kit

A fresh design system and set built from scratch in this folder: 13 boards
(6 feed tiles, 4 stories, 2 wide cards, 1 vertical admissions post), all
facts checked against the live website copy and content model, rendered
and visually QA’d board by board.

## Design system — “Aurora Poster”

- **Palette (brand book + extended blends):** Deep Forest `#072A1F`,
  Brunswick Green `#0B3B2B`, Emerald `#17755A`, Antique Gold `#E2B026`,
  Light Gold `#F5D367`, Brass `#B8912E`, Chartreuse `#B5C93C`,
  Sage Mist `#DCE8E1`, Chalk `#FAF9F5`, Obsidian `#1A1C1E`. Every piece
  blends at least two primaries through aurora gradient meshes; the lead
  supporting colour rotates per board so the set never reads flat.
- **Type:** Anton for display headlines (condensed poster capitals),
  Archivo for kickers/UI, Inter for body, Georgia italic for one accent
  line per piece. Maximum two families per board plus the serif accent.
- **Motifs:** sticker pills rotated −3°, seal badge (`4×4×4×16`),
  arch and circle photo masks, ticket-style fee card, glass-dark stat
  cards, ticket CTA band with QR. Consistent crest lockup, footer format
  and WhatsApp number across the set; variety lives in composition
  (each board has a distinct skeleton and photo placement).
- **Safe zones:** feed/vertical padding 72 px (64 px vertical board);
  stories keep all vital copy between 180 px top and 180 px bottom
  clear of platform UI.

## Boards

| File | Size | Concept |
|---|---|---|
| `feed-01-launch-hero.png` | 1080×1080 | “School, reimagined.” Giant Anton type beside an arch photo of learners in a live class |
| `feed-02-formula.png` | 1080×1080 | `4×4×4×16` equation hero on obsidian aurora, four stat cards |
| `feed-03-no-school-run.png` | 1080×1080 | Full-bleed learner-at-desk photo, bottom scrim headline |
| `feed-04-skills-fridays.png` | 1080×1080 | Extra Skills Fridays: numbered skill rows beside an arch music photo |
| `feed-05-cambridge-pathway.png` | 1080×1080 | Pathway steps (Grade R → languages → IGCSE → Grade 12 finals) beside a staff portrait arch |
| `feed-06-enrol-cta.png` | 1080×1080 | Gold CTA: seal, Christmas special pill, QR + WhatsApp band |
| `story-01-hook.png` | 1080×1920 | Full-bleed library photo, “What if school came to you?” |
| `story-02-formula.png` | 1080×1920 | Equation hero with 2×2 stat bento |
| `story-03-skills-fridays.png` | 1080×1920 | Split photo/panel skills board |
| `story-04-enrol-cta.png` | 1080×1920 | Gold CTA story with large QR band |
| `wide-x-announcement.png` | 1600×900 | X announcement: type panel + hero collage |
| `wide-li-link-card.png` | 1200×627 | LinkedIn/Facebook link card |
| `vertical-admissions-2027.png` | 1080×1350 | Admissions poster: photo circles, tuition ticket card, QR band |

Contact sheets: `sheet-feed.png`, `sheet-stories.png`,
`sheet-wide-vertical.png` in `_export/`.

Source: `boards.html` + `design.css`. Assets (crest, fonts, QR, photos)
are self-hosted in `assets/` — zero external requests.

## Fact check (against the live site)

Every claim below was verified against triple4c.com content as built today
(`HomePage`, `CurriculumPage`, `HowItWorksPage`, `PricingTable`, `term.ts`):

| Claim used | Source on site |
|---|---|
| 4 days a week, 4 hours a day, 4 lessons a day | Hero, How-it-works, FAQ |
| Max / capped at 16 learners | Hero, FAQ, formula sections |
| 100% live lessons, certified teachers on camera | FAQ, HomePage “why it works” |
| Grade R–12, Cambridge curriculum to final exams; Cambridge IGCSE prep; mock exams; regional languages Afrikaans, Kiswahili, isiZulu; exam-centre registration guidance | Curriculum page |
| Extra Skills Fridays: coding, website building, and more | HomePage + About (skills Fridays) |
| Recordings included for review | How-it-works, FAQ |
| Term 1 2027 starts 11 January 2027 | `src/lib/term.ts` (TERM_START_ISO) |
| Tuition R 1 500 / R 2 500 / R 3 500 / R 4 500 per month by phase | `PricingTable.tsx` |
| Annual registration fee applies; final exam fees excluded | Pricing fine print |
| Christmas special: 10% off all terms, code CHRISTMAS10, until 26 Dec 2026, new registrations | HomePage Christmas band + print flyer v6 |
| WhatsApp +27 71 000 8159 | Contact page (SA number) |
| Teachers are professional/certified, international | Site copy + brief |
| Tagline “Preserving Fresh Minds Globally” | Brand |

Nothing else is claimed: no pass rates, rankings, learner counts,
testimonials, or outcomes. Alt text for publishing:

- `feed-01`: “Triple 4 Curriculum crest and learners in a live online class. Headline: School, reimagined. Grade R to 12, worldwide.”
- `feed-02`: “The Triple 4C formula, 4 by 4 by 4 by 16, with four stat cards for days, hours, lessons and class size.”
- `feed-03`: “A learner at a desk at home joining a live class on a laptop. Headline: No school run.”
- `feed-04`: “A learner playing violin. Headline: Fridays build real skills. Coding, website building, and lots more.”
- `feed-05`: “A Triple 4 Curriculum teacher portrait beside the Cambridge pathway steps from Grade R to final exams.”
- `feed-06`: “Gold enrolment card: Don’t miss out, limited spaces, seal 4 by 4 by 4 by 16, QR code and WhatsApp number.”
- Stories/wide/vertical: same pattern — headline plus photograph description; never name a learner.

## Photography & consent

Photos are the school’s supplied set (`classroom.jpg`, `learner3.jpg`,
`violin.jpg`, `hero-collage.jpg` from the website hero, plus staff
portraits `wonder.jpg` / `lungile.jpg` already published in
`src/data/team.ts`). Learner faces (`classroom`, `learner3`, `violin`,
hero collage) must only be posted with written guardian consent on file,
per the main social kit rules. Crops keep faces clear of type and UI:
arch/circle masks, bottom scrims, and explicit `object-position` per board.

## Re-rendering

Boards render with Playwright (Edge channel) element screenshots at exact
board size:

```js
const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
// per board i (1..13):
await page.goto(`boards.html?export=1&p=${i}`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.locator('.art').nth(i - 1).screenshot({ path: '_export/<name>.png' });
```

The QR in `assets/qr-admissions-2027.png` encodes
`https://triple4c.com/admissions?utm_source=social&utm_medium=qr&utm_campaign=rebrand2027`
(generated offline with segno, dark `#0B3B2B` on white).
