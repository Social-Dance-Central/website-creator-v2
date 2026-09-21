# Legacy-content fix list — local

Generated 2026-09-21T20:37:30.339664+00:00 · 192.168.97.2/32/postgres
Source: read-only `scripts/list-legacy-occurrences.mjs` (companion to the count scanner).

## Summary

| Category | Kind | Count |
|---|---|---:|
| gallery images | action | 0 |
| button style “primary” | action | 7 |
| action “scroll” | action | 0 |
| hero focal (desktop) | action | 6 |
| hero focal (mobile) | action | 0 |
| card focal | action | 16 |
| legacy card-grid background | autosave | 0 |
| github_repo in settings jsonb | appendix | 4 |
| testimonial legacy author | appendix | 0 |
| testimonial legacy photo | appendix | 0 |
| **total occurrences** | | **33** |

## How to use

- Work top-down: pages are ordered by how many **manual** fixes they carry.
- Each `- [ ]` item is one editor action. A plain **Save does NOT** re-normalize
  `content`-jsonb values, so you must touch the named control for those.
- **Auto-heals on Save** items just need the page opened and Saved once.
- Re-run this script anytime — the list shrinks as you fix pages (progress tracker).

## Pages needing manual fixes (6)

### import-clases-bachata — “Clases de Bachata y Salsa Rolerotation - en Madrid Bachata”
repo: `—` · id: `b5733269` · 6 manual item(s)

- [ ] **button style “primary”** — “Contáctanos” (button #1) · `buttonStyle/style/ctaStyle` = `[{"buttonType": "whatsapp", "buttonLabel": "Escríbenos al Whatsapp", "buttonStyle": "primary", "buttonTarget": "+34 622 82 97 49", "buttonSubtitle": "Pregúntanos tus dudas por whatsapp o rellena tu matrícula debajo", "bu`  
  → In the Button/CTA editor set the style to **Solid**.
- [ ] **hero focal (desktop)** — hero (page-level) · `hero_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/3ff4cf1b-1770139140244.JPEG`  
  → Open **Hero** and drag the focal-point picker (saves `hero_image_focal`).
- [ ] **card focal** — “Intensivos de verano” (image #3) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/intensivos-de-verano.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Horario de clases 2026” (image #0) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/fe7f7b53-1770139492997.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Sobre nosotros” (about #4) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/7e363923-1770140357911.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Nuestro Horario 2026” (about #18) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/15d17e45-1770139422550.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.

### page-3d82e70b — “CLONED-Clases de Bachata y Salsa Rolerotation - en Madrid Bachata”
repo: `—` · id: `4b6932e1` · 6 manual item(s)

- [ ] **button style “primary”** — “Contáctanos” (button #1) · `buttonStyle/style/ctaStyle` = `[{"buttonType": "whatsapp", "buttonLabel": "Escríbenos al Whatsapp", "buttonStyle": "primary", "buttonTarget": "+34 622 82 97 49", "buttonSubtitle": "Pregúntanos tus dudas por whatsapp o rellena tu matrícula debajo", "bu`  
  → In the Button/CTA editor set the style to **Solid**.
- [ ] **hero focal (desktop)** — hero (page-level) · `hero_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/3ff4cf1b-1770139140244.JPEG`  
  → Open **Hero** and drag the focal-point picker (saves `hero_image_focal`).
- [ ] **card focal** — “Horario de clases 2026” (image #0) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/fe7f7b53-1770139492997.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Intensivos de verano” (image #3) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/intensivos-de-verano.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Sobre nosotros” (about #4) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/7e363923-1770140357911.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Nuestro Horario 2026” (about #18) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/15d17e45-1770139422550.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.

### page-c1dd4966 — “Clases de Bachata y Salsa Rolerotation - en Madrid Bachata”
repo: `—` · id: `c1dd4966` · 6 manual item(s)

- [ ] **button style “primary”** — “Contáctanos” (button #1) · `buttonStyle/style/ctaStyle` = `[{"buttonType": "whatsapp", "buttonLabel": "Escríbenos al Whatsapp", "buttonStyle": "primary", "buttonTarget": "+34 622 82 97 49", "buttonSubtitle": "Pregúntanos tus dudas por whatsapp o rellena tu matrícula debajo", "bu`  
  → In the Button/CTA editor set the style to **Solid**.
- [ ] **hero focal (desktop)** — hero (page-level) · `hero_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/3ff4cf1b-1770139140244.JPEG`  
  → Open **Hero** and drag the focal-point picker (saves `hero_image_focal`).
- [ ] **card focal** — “Horario de clases 2026” (image #0) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/fe7f7b53-1770139492997.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Intensivos de verano” (image #3) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/intensivos-de-verano.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Sobre nosotros” (about #4) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/7e363923-1770140357911.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Nuestro Horario 2026” (about #18) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/15d17e45-1770139422550.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.

### socialdancestudiosbcn — “Social Dance Studios BCN”
repo: `—` · id: `862751dd` · 6 manual item(s)

- [ ] **button style “primary”** — “Contáctanos” (button #1) · `buttonStyle/style/ctaStyle` = `[{"buttonType": "whatsapp", "buttonLabel": "Escríbenos al Whatsapp", "buttonStyle": "primary", "buttonTarget": "+34 622 82 97 49", "buttonSubtitle": "Pregúntanos tus dudas por whatsapp o rellena tu matrícula debajo", "bu`  
  → In the Button/CTA editor set the style to **Solid**.
- [ ] **hero focal (desktop)** — hero (page-level) · `hero_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/3ff4cf1b-1770139140244.JPEG`  
  → Open **Hero** and drag the focal-point picker (saves `hero_image_focal`).
- [ ] **card focal** — “Horario de clases 2026” (image #0) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/fe7f7b53-1770139492997.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Intensivos de verano” (image #3) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/intensivos-de-verano.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Sobre nosotros” (about #4) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/7e363923-1770140357911.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.
- [ ] **card focal** — “Nuestro Horario 2026” (about #18) · `card_background_image_focal` = `https://media.socialdancecentral.com/pages/c1dd4966-e473-4773-a6ef-f8a638984ddd/media/15d17e45-1770139422550.jpg`  
  → Open the section’s **Card background** panel and drag the focal-point picker.

### import-bachata-sphere — “BACHATA SPHERE”
repo: `—` · id: `55dab773` · 4 manual item(s)

- [ ] **button style “primary”** — “Third edition! 28-31 August 2026” (button #9) · `buttonStyle/style/ctaStyle` = `[{"buttonType": "url", "buttonLabel": "Book Your Pass Now!", "buttonStyle": "primary", "buttonTarget": "https://www.billetweb.fr/bachata-sphere-festival-3", "buttonAlignment": "center"}]`  
  → In the Button/CTA editor set the style to **Solid**.
- [ ] **button style “primary”** — “Third edition!” (button #15) · `buttonStyle/style/ctaStyle` = `[{"buttonLabel": "Book your pass now!", "buttonStyle": "primary", "buttonTarget": "https://www.billetweb.fr/bachata-sphere-festival-3", "buttonSubtitle": "", "buttonAlignment": "left"}]`  
  → In the Button/CTA editor set the style to **Solid**.
- [ ] **button style “primary”** — “THE LINEUP” (button #16) · `buttonStyle/style/ctaStyle` = `[{"buttonLabel": "Discover", "buttonStyle": "primary", "buttonTarget": "bachatasphere.com/lineup", "buttonAlignment": "center"}]`  
  → In the Button/CTA editor set the style to **Solid**.
- [ ] **hero focal (desktop)** — hero (page-level) · `hero_image_focal` = `https://media.socialdancecentral.com/pages/a043a88c-6fce-4ba2-a9fe-f822220bfbe3/Capture_d_e_cran_2026-07-04_a_15.14.22.png`  
  → Open **Hero** and drag the focal-point picker (saves `hero_image_focal`).

### import-neon-reign — “The Neon Reign of Rhythm”
repo: `—` · id: `528fc88e` · 1 manual item(s)

- [ ] **hero focal (desktop)** — hero (page-level) · `hero_image_focal` = `https://media.socialdancecentral.com/pages/4ab204e1-a40b-46cf-8ef4-e5cb1aa3f5f8/media/986482c7-1782920525625.jpg`  
  → Open **Hero** and drag the focal-point picker (saves `hero_image_focal`).

## Appendix — informational (no editor action)

### github_repo in settings jsonb (4)
Plumbing only — backfills to the pages_v2 column on the next admin save. No editor action.
- import-bachata-sphere · page `55dab773` · `sdc-bachatasphere.com`
- import-social-dance-club · page `ddf94453` · `sdc-socialdanceclubfr`
- import-neon-reign · page `528fc88e` · `sdc-bachatabeyond.com`
- import-clases-bachata · page `b5733269` · `sdc-rolerotationacademy.com`

### testimonial legacy author (0)
Dead field (renderer ignores it). No editor action; code-only cleanup follow-up.
- _none_

### testimonial legacy photo (0)
Dead field (renderer ignores it). No editor action; code-only cleanup follow-up.
- _none_

