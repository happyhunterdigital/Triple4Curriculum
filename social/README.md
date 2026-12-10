# Triple 4 Curriculum social kit

Launch content that introduces the school across Instagram, Facebook, X,
LinkedIn and TikTok, built on the brand book palette and the positioning in
`docs/social-launch.md`.

## What is here

| File | What it is |
|---|---|
| `social-copy.md` | The content: seven posts written per platform, three short video scripts, hashtag banks, alt text, two week publishing order and reply guidance |
| `tiles.html` | Six 1080x1080 feed tiles, typographic |
| `photos.html` | Four 1080x1080 photo tiles, one 1080x1920 story and one 1600x900 link card |
| `vertical.html` | Three 1080x1920 story and reel frames |
| `whatsapp-stories-7day.html` | Seven-day WhatsApp story pack (1080x1920): Day 1 no school run, Day 2 less homework hassle, Day 3 the 4x4x4x16 formula, Day 4 extra skills Fridays, Day 5 Fridays build the future, Day 6 Cambridge pathway, Day 7 enrol-now CTA. Cambridge wording, WhatsApp +27 71 000 8159 |
| `vertical-admissions-2027.html` | Previous 1080x1350 vertical post for the 2027 admissions campaign; retained for reference |
| `vertical-admissions-2027-v5.html` | Previous 1080x1350 vertical post for the 2027 admissions campaign; retained for reference |
| `vertical-admissions-2027-v6.html` | Current 1080x1350 vertical post for the 2027 admissions campaign, matching the v6 A5 flyer |
| `wide.html` | 1600x900 for X and 1200x627 for LinkedIn and Facebook link cards |
| `social.css` | Design system: palette, type, rows, stat block, photography, duotone, split panels |
| `assets/` | Crest, original and with the white background keyed out, plus the admissions QR |
| `assets/photos/` | The five school photographs |
| `_export/` | Rendered PNGs, ready to post |
| `_export.html` | Local render helper, see below |

## Rendered assets

```
tile-01-hero.png          1080x1080   launch
tile-02-four.png          1080x1080   the 4-4-4 model
tile-03-difference.png    1080x1080   teachers, class size, Fridays
tile-04-sixteen.png       1080x1080   the class cap
tile-05-weekend.png       1080x1080   balance
tile-06-cta.png           1080x1080   enrolment
photo-01-teacher.png      1080x1080   photo, "Every lesson. A real teacher."
photo-02-childhood.png    1080x1080   photo duotone, "Four days of school."
photo-03-sixteen.png      1080x1080   photo band, "16 learners."
photo-04-taught.png       1080x1080   photo split, "Taught by people who know your child's name."
story-01-hook.png         1080x1920   story and reel cover
story-02-model.png        1080x1920   story explainer
story-03-cta.png          1080x1920   story close
story-photo-family.png    1080x1920   photo story, "What if school fit your family?"
wa-day1-no-school-run.png          1080x1920   WhatsApp 7-day pack, Day 1
wa-day2-homework-hassle.png        1080x1920   WhatsApp 7-day pack, Day 2
wa-day3-formula.png                1080x1920   WhatsApp 7-day pack, Day 3
wa-day4-skills-fridays.png         1080x1920   WhatsApp 7-day pack, Day 4
wa-day5-future-fridays.png         1080x1920   WhatsApp 7-day pack, Day 5
wa-day6-cambridge-pathway.png      1080x1920   WhatsApp 7-day pack, Day 6
wa-day7-dont-miss-out.png          1080x1920   WhatsApp 7-day pack, Day 7 CTA
wa-7day-contact-sheet.png          1280x1138   QA contact sheet of the 7-day pack
wide-x-1600x900.png       1600x900    X and link previews
wide-li-1200x627.png      1200x627    LinkedIn and Facebook card
wide-photo-school.png     1600x900    photo link card, "School that fits a childhood."
vertical-admissions-2027.png      1080x1350  previous admissions campaign post
vertical-admissions-2027-v5.png   1080x1350  previous v5 admissions campaign post
vertical-admissions-2027-v6.png   1080x1350  current admissions campaign post for WhatsApp and Facebook
```

The typographic set and the photo set are designed to run together: use the
typographic tile as the announcement and the photo tile as the follow up in
the same week, or run them as a two up carousel.

`vertical-admissions-2027-v6.png` is the current 2027 admissions campaign post.
It replaces `vertical-admissions-2027-v5.png` for active use; the older files are
retained for reference. It mirrors the A5 flyer in
`../print/t4c-flyer-a5-v6-admissions-2027.html`: crest, name, "Admission in
progress" hook and headline, an online-class browser hero with a live lesson
badge, the 4-4-4 rhythm, class size, three selling points, the 11 January 2027
term start, and a direct CTA with phone, email, address and QR
code. It is 1080x1350 because that fits a parent WhatsApp or Facebook feed
without cropping the CTA. Use the same guardian-consent check listed below
before posting the classroom photograph.

## Design rules

- Brunswick Green `#0B3B2B`, Antique Gold `#E2B026`, Chalk White `#FAF9F5`,
  Obsidian Black `#1A1C1E`, straight from the brand book.
- Plus Jakarta Sans for headlines, Inter for body, Georgia italic only for the
  "Online School" line and for editorial standfirsts.
- The crest never prints below 80 px wide, with about a fifth of its width in
  clear space. Tiles use 108 px, so one asset set stays consistent.
- Gold on white uses the darker `--gold-ink` tint for small type; gold stays
  pure for display sizes and on dark grounds.
- No third-party fonts or scripts. Nothing loads from outside this repository.

## Photography

The five photographs are the ones supplied by the school, copied from
`print/assets/photos/`. They are the same files, so cropping notes and the
resolution caveat in `print/README.md` apply here too.

- Text never sits over a face. Each photo tile uses a `.scrim` gradient that
  is opaque where the copy is and clear where the subject is.
- The crest sits in a white `.plate` disc. The keyed out crest needs a light
  ground to read against a photograph.
- `photo-02-childhood.png` is a duotone: grayscale, contrast lifted, then
  Brunswick Green in `multiply` at 66 percent. It keeps the palette to one ink
  without losing the face.
- `photo-03-sixteen.png` is a photo band over a solid Brunswick Green field,
  so the number is set in flat gold on flat green rather than over image.

### Consent

`classroom.jpg`, `violin.jpg` and `learner3.jpg` show identifiable learners and
are used on `photo-01`, `photo-02`, `photo-03`, `story-photo-family` and
`wide-photo-school`. Do not post any of them without written guardian consent
on file. `photo-04-taught.png` uses `wonder.jpg`, a staff portrait already
published in `src/data/team.ts`.

## Re-rendering

```powershell
chrome --headless=new --disable-gpu --hide-scrollbars `
  --default-background-color=00000000 `
  --window-size=1080,1080 `
  --screenshot="tile-01-hero.png" `
  "file:///path/to/social/_export.html?src=tiles.html&w=1080&h=1080&p=1"
```

`p` selects the artboard in the file: 1 to 6 for `tiles.html`, 1 to 6 for
`photos.html`, 1 to 3 for `vertical.html`, 1 to 2 for `wide.html`. Use
`--window-size=1080,1920` for vertical and `1600,900` or `1200,627` for wide.
`--default-background-color=00000000` keeps the corners transparent, which
matters for stories.

The admissions posts render directly, without `_export.html`:

```powershell
chrome --headless=new --disable-gpu --hide-scrollbars `
  --window-size=1080,1350 `
  --screenshot="_export/vertical-admissions-2027-v6.png" `
  "file:///path/to/social/vertical-admissions-2027-v6.html?export=1"
```

Chrome writes nothing if `--user-data-dir` is reused, so give each run its own
temporary profile directory.

## Before posting

1. Check every claim against `docs/social-launch.md`; the numbers and names in
   the copy are taken from there.
2. Never post a learner's face or name without written guardian consent.
3. Use the UTM link for that platform, not the bare homepage.
4. Add the alt text from `social-copy.md` section 8, and describe the
   photograph as well as the headline in the photo set.
5. Burn captions into every video and say the URL out loud at the end.

## Consent note

These are static assets. The only scripts in this folder are the first-party
export helper and the small page-scroll helper at the end of each artboard,
used for local rendering. No analytics, pixels or third-party requests.
