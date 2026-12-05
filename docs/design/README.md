# Spotr design system

The visual language of the early-access landing page (`apps/web`), written so the iOS and
Android app UI and onboarding can match it. Values come straight from the code; the source
of truth is `apps/web/src/app/globals.css` and the components in `apps/web/src/components`.

Screenshots of every section, desktop and mobile, are in [`screenshots/`](screenshots/).

| Desktop | Mobile |
| --- | --- |
| ![Hero, desktop](screenshots/desktop/01-hero.jpg) | ![Hero, mobile](screenshots/mobile/01-hero.jpg) |

## Principles

1. **Black, white and one lime.** Everything is monochrome; lime marks the payoff (the logged
   set, the primary action, the second half of a headline). If two things are lime, one is wrong.
2. **Glass is a material, not a decoration.** Use it for things that float over content
   (navigation, inputs, cards on top of a scene), never as a background fill.
3. **Quiet until it matters.** No glows on text, no background grids or noise. Motion explains
   what happened (a set slid in, a value changed); it doesn't loop for attention.
4. **Say less.** Short, plain sentences. The product's own phrases are the copy.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `ink` | `#000000` | Every background. True black, not near-black. |
| `text` | `#F5F5F7` | Primary text. |
| `lime` | `#B4F22E` | Brand accent: primary button, logged values, headline payoff, focus ring. |
| `lime-soft` | `#CFFF6A` | Primary button hover/pressed. |
| `text-secondary` | white at 55–60% | Body copy, descriptions. |
| `text-tertiary` | white at 35–45% | Labels, metadata, placeholders. |
| `hairline` | white at 10–12% | Dividers between list rows and sections. |
| `fill-subtle` | white at 5–7% | Rows inside cards (set rows, chat bubbles). |
| `lime-tint` | lime at 12% + 1px lime ring at 30% | "Needs confirming" state. |

The lime is sampled from the logo's `r`. Lime text sits only on black.

## Type

Native system type: **SF Pro** on Apple devices (Display for headings, Text for body),
Segoe UI Variable on Windows, Roboto on Android. In the app, just use the system font.

| Style | Size | Weight | Tracking | Line height |
| --- | --- | --- | --- | --- |
| Display (hero line) | 52–106 px, fluid | 600 | -0.045em | 0.98 |
| Title (section) | 35–70 px, fluid | 600 | -0.04em | 1.02 |
| Headline (card title) | 19–35 px | 600 | -0.01 to -0.03em | 1.1 |
| Body large | 17–19 px | 400 | 0 | 1.6 |
| Body | 15–16 px | 400 | 0 | 1.6 |
| Label | 13 px | 400–500 | 0 | 1.4 |

Headlines are full stops, not questions: "Say the set. It's logged." The second sentence is lime.
Numbers use tabular figures (`font-variant-numeric: tabular-nums`) so weights and reps don't jump.

App mapping (iOS): Display ≈ `.largeTitle` scaled up, Title ≈ `.title`, Body ≈ `.body`,
Label ≈ `.footnote`. Keep the tight negative tracking on anything 28 pt and above.

## Space, size and shape

- Base unit 4 px. Common steps: 8, 12, 16, 24, 32, 48, 64.
- Page gutters: 20 px on phones, 32 px from 640 px wide. Content max width 1152 px.
- Section padding: 112 px on phones, 160 px on desktop. Sections breathe; don't stack cards.
- Corner radii: pills `999` (buttons, inputs, nav, chips); cards 24–36; set rows 12; phone frame 48.
- Touch targets at least 44 × 44 pt.

## Liquid glass

The signature material. On the web it's built in `LiquidGlass.tsx`; in the app, prefer the
system Liquid Glass on iOS 26+ (SwiftUI `glassEffect`, or Expo's glass view if your SDK has it)
and fall back to a blurred material elsewhere.

What makes it read as glass, in order of importance:

1. **Refraction at the edge.** The content behind bends near the rim (web: an SVG displacement
   map, 16–28 px bezel). Without this it's just frosted plastic.
2. **Specular rim.** A bright 1–1.5 px highlight on the top-left inner edge, a dimmer one bottom-right
   (`inset 1.5px 1.5px 1px -1px rgba(255,255,255,0.55)` plus a 0.5 px white ring at 22%).
3. **Light fill and blur.** White at 3.5% over an 18 px blur with 170% saturation.
4. **Sheen.** A top-to-middle gradient, white 7% → 0.

Don't put glass on glass, and don't use it for long reading text.

## The bubble (3D)

The logo's glass bubble is a real 3D object, modelled in Blender (`apps/web/blender/`):
squircle glass shell, earbud, dumbbell. Exported as `apps/web/public/models/spotr.glb` (Draco,
~200 KB) and rendered photoreal in Cycles (`apps/web/public/render/bubble.png`).

- Glass: thin walled, IOR ≈ 1.12–1.18, no roughness, clear coat.
- Rim light: white on the top-left edge, lime on the bottom-right edge, as in the logo.
- Lime glow sits behind/below the bubble, never outside it on the page.
- Interaction: gentle tilt toward the touch/cursor (under ~11°, slow easing), a squash and a
  dumbbell spin on tap, a liquid "drop-in" spring when it first appears.

Good app uses: launch screen, onboarding first screen, empty states, the "listening" indicator.

## Components

Each is in `apps/web/src/components`.

- **Primary button** (`WaitlistForm`): lime pill, black 15 px semibold text, 12 × 20 px padding.
  Pressed: scale 0.97. One per screen.
- **Secondary button** (`Nav`): white pill, black 13 px medium text. Hover turns lime.
- **Text input**: glass pill with the primary button inside it on the right. Focus: 1 px lime ring.
- **Segmented choice** ("I use iPhone / Android"): plain text options; selected is a white pill
  with black text.
- **Navigation bar**: floating glass pill, 12–16 px from the top. A glass highlight slides
  under the hovered or current item. Hides on scroll down, returns on scroll up. A 1 px lime
  line along its bottom shows progress.
- **Live activity card** (`VoiceDemo`): glass card on the lock screen with the exercise, a
  lime waveform while listening, and set rows (`Set 2 · 85 kg × 8 ✓`).
- **Set row**: fill-subtle row, radius 12. Label left in tertiary, value right in semibold
  tabular figures. A new or changed value flashes lime and fades to white over ~1.2 s.
  A corrected value shows the old one struck through first.
- **Confirmation state**: lime-tint row with a dashed lime border and "Confirm?".
- **Spotr reply** (`VoiceDemo`, `VoicePlayground`): glass bubble with a small lime sound icon
  and the spoken text.
- **List rows** (`Faq`, `Features` on phones): hairline dividers, no cards; chevron rotates 180°.
- **Feature panel** (`Features`): large glass card with a small live illustration, a 01/06 counter,
  title and one-sentence body.

## Motion

Full values (every spring, curve, loop, the glass recipe and the bubble's shader and motion), with
SwiftUI equivalents: [motion.md](motion.md). Vector and 3D assets: [assets/](assets/).

| Purpose | Value |
| --- | --- |
| Standard ease | `cubic-bezier(0.16, 1, 0.3, 1)` (fast out, long settle) |
| Enter / reveal | 0.8–1.2 s, fade + 14–20 px rise. Headlines rise line by line from a mask. |
| UI change (rows, toggles) | spring, stiffness 400–420, damping 28–34 |
| Press | scale 0.97 |
| Value changed | lime → white over 1.2 s |
| Scroll stories | pinned sections whose content advances with scroll (how it works, features) |

Always respect reduced motion: no loops, no parallax, no 3D wobble; content still appears.

## Sound

- A logged set plays the app's own `command-beep.wav` (same file as the voice pipeline).
- Questions and corrections are spoken: "Did you mean: Log 15 reps 60 kg?", "Correct to 7 reps.",
  "Undo last action.", "I didn't recognize that. Please try again."
- Sound only after the user has interacted, with a visible on/off control.

## Tone of voice

- **Short and plain.** "Say the set. It's logged." "Works without signal." One idea per sentence.
- **Second person, present tense.** "Call out the weight and reps." Not "Users can…".
- **Concrete over clever.** Real numbers (80 kg × 8, two hours, 2:00 rest), real phrases.
- **Gym language.** Sets, reps, kilos, PR, rest, superset. No "fitness journey", "unlock",
  "revolutionise", "seamless".
- **Honest.** Say what it does today; no locked-screen promises in demos, no invented stats.
- **Calm.** No exclamation marks, no emoji, sentence case everywhere.
- **Use the app's own words** for commands and replies, so the site, the voice and the app
  all sound like one product.

## Don'ts

- No trendy AI-template patterns: grid or dot backgrounds, film grain, cursor spotlights,
  neon glows on text, small monospace uppercase "eyebrow" labels, bento grids.
- No extra accent colours, gradients on text, or drop shadows on type.
- No glass behind body text, no glass on glass.
- No deep links into the app from the web (only the `spotr://` scheme exists); link to tester
  or store pages.

## Screenshots

`screenshots/desktop/` (1440 × 900) and `screenshots/mobile/` (390 × 844), one per section:

1. `01-hero`: the logo is the hero; the bubble is live 3D.
2. `02-hero-scroll`: letters part, the bubble lifts out.
3. `03-how-it-works`, `04-how-it-works-confirm`: scroll story on a locked phone.
4. `05-features`: glass panels (a sliding rail on desktop).
5. `06-try-it`: the voice playground after a few commands.
6. `07-demo-slot`: placeholder for the clickable prototype.
7. `08-privacy`, `09-faq`, `10-signup`.
