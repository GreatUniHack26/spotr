Design a mobile app called **Spotr**: a hands-free strength-training logger for iPhone and Android.

**What it does**
Lifters keep their phone in their pocket and log sets by speaking through their earbuds, for example "100 kilos for 5", "switch to squat" or "rest 90 seconds". The app works fully offline and syncs in the background. When it isn't sure what it heard, it flags the set "check me" instead of guessing. Users can also ask the coach questions about their training.

**Who it's for**
Gym-goers aged 18–35, from beginners to serious lifters. Today they use Hevy or Strong. They need something they'll want to open every training day and can use mid-set, sweaty and out of breath.

---

## Where the design is today (build on this)
We already have a working mockup. Use it as the starting point: keep what works, push it further and fix what's weak.

**Style: "Frost"**
- Dark UI with frosted-glass cards and buttons: translucent, soft blur, thin light edges, subtle shadows.
- Text sits on solid, high-contrast glass so it stays readable.
- Backgrounds are ONE flat, solid colour. No gradients, glow blobs, grain or neon; we tried those and they looked like "AI slop".
- Cool palettes only, switchable in settings:
  - Ocean (deep navy + electric blue; the current favourite)
  - Glacier (cyan/teal)
  - Aurora (deep violet + teal)
  - Indigo
  - Emerald
  - Arctic (icy silver)
  - Graphite (cool greys)
- No warm colours (amber, orange) and no lime green; both were rejected.
- Primary actions are big white pill buttons. Secondary actions are frosted pills or icon tiles. Use one accent colour per palette.
- Buttons feel alive: they lift on hover, shrink and ripple on press, and the tick pops when a set is logged.
- Clean bold sans-serif type, big numbers and large tap targets. Lowercase "spotr" wordmark.

**Screens as they are now**
- **Home / Routines:**
  - Wordmark, plus a small round Import icon (Hevy/Strong).
  - One large "Start empty workout" card with a round play button. It becomes "Resume workout" during a workout.
  - A row of 3 compact icon tiles: Exercise library, Create routine, Suggest a workout.
  - "Your routines" as a list of cards, each with a small Start button.
  - We moved away from stacked full-width buttons, which looked bad.
- **Active workout (Hevy-inspired):**
  - Header: workout name, live timer and Finish.
  - Summary row: volume, sets and exercises.
  - A thin progress bar.
  - Exercise chips with progress rings; the selected chip is a raised glass pill.
  - Current exercise card with equipment and rest-time chips.
  - Set table with columns Set / Previous / kg / Reps / ✓. Planned sets show last time's numbers in grey; one tap on ✓ logs them, and tapping a row edits it. Done rows turn solid with an accent tick, and a PR badge appears on a new best.
  - A "Next up" card.
  - A floating rest-timer bar: countdown ring, −15 / +15 and Skip. It turns into "Go lift" when the rest is over.
- **Voice screen:**
  - Voice only, no clutter and no suggestion chips.
  - A ChatGPT-style **liquid-glass blob** in the centre: clear glass, palette colour swirling inside, a soft highlight, and a shadow on the floor. It floats and bobs.
  - The blob leans toward your finger, swells to your voice with soft pulsing rings, pulses while thinking, and squishes when tapped.
  - One line of text under it changes from "Tap to talk" to what it heard to "Logged Bench Press: 100 kg × 5".
  - At the bottom: a glass text field with round send and close buttons.
  - (We tried a glass dumbbell mascot with a face; we went back to the blob.)
- **Floating voice button:**
  - A small living liquid-glass blob on every screen that slowly changes shape.
  - It leans toward your finger and shows a "Talk to Spotr" label.
  - During a workout a dot circles it, and during rest a ring counts down the rest time.
  - Tapping it expands it into the voice screen.
- **Profile:**
  - Avatar, title, "Last trained…" and a round Activity button.
  - One stats card: workouts, sets and volume.
  - A Performance / History segmented control.
  - A strength-comparison row.
  - **Muscle ranking area:**
    - An overall rank card with a hexagon tier badge.
    - A tier ladder: Beginner → Novice → Intermediate → Advanced → Elite.
    - A ranked leaderboard of muscle groups. Each row has a tier badge, estimated 1RM, a progress bar and "4 kg to Intermediate". Rows expand to show the best lift, sets, volume, × bodyweight and tier thresholds.
    - Untrained groups show "Not trained yet".
    - It is "Locked" until bodyweight is added.
- **History:** workout cards with a date block and one summary line. They expand to show sets per exercise ("60×8 · 62.5×8").
- **Other screens** use the same style: onboarding, exercise library, routine editor, activity, settings (with a palette picker), and offline / "saved on device" status.

---

## What I want from you
1. **Ask me questions about my preferences first**, for example:
   - what to keep or change from the current design
   - mood and personality
   - light vs dark
   - which palette
   - typography
   - apps or brands I like
   - how playful vs serious it should be
   - how the voice blob should behave

   Then use my answers.
2. **Be creative and build on the current design.** Give me 3–4 distinct directions that evolve Frost, each pushing it a different way (e.g. more premium and minimal, more sporty and energetic, more playful, more data-rich). Explain the idea behind each in one line, and say what you kept and what you changed.
3. Design these screens for each direction (iPhone, 390×844):
   - Onboarding
   - Home / Routines
   - Active workout (most important)
   - Rest timer
   - Voice screen
   - Floating voice button
   - Profile with the muscle ranking
   - History
   - Exercise library
   - Routine editor
   - Settings
4. Also show:
   - a flagged "check me" set
   - offline status
   - a lock-screen live activity while it's listening
   - empty states
   - a finish-workout summary with PRs
5. Deliver high-fidelity screens plus a small design system for each direction: colour tokens, type scale, glass buttons and cards, icons, motion notes.
