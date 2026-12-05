# Motion, glass and bubble specs

Exact values from the landing page (`apps/web/src`), with SwiftUI equivalents for the iOS app.
Every value below is what ships on the web today; file references point at the source.

## Springs

The web uses Motion springs with mass 1 unless noted. `stiffness` and `damping` map 1:1 to
SwiftUI `.interpolatingSpring(mass:stiffness:damping:)`. The `response` / `dampingFraction`
columns are the same spring for `.spring(response:dampingFraction:)`.

| Use | Web | SwiftUI `.spring(response:dampingFraction:)` | Source |
| --- | --- | --- | --- |
| Selection pill, nav highlight, toggles | stiffness 420, damping 34 | 0.31, 0.83 | `Nav.tsx` |
| List rows appearing (voice replies) | stiffness 400, damping 32 | 0.31, 0.80 | `VoicePlayground.tsx` |
| Set rows insert / layout change | stiffness 380, damping 28 | 0.32, 0.72 | `VoiceDemo.tsx` |
| Bar hide / show on scroll | stiffness 300, damping 32 | 0.36, 0.92 | `Nav.tsx` |
| Success card in | stiffness 260, damping 26 | 0.39, 0.81 | `WaitlistForm.tsx` |
| Success check pop (delay 0.1 s) | stiffness 420, damping 18 | 0.31, 0.44 | `WaitlistForm.tsx` |
| Progress line follow | stiffness 200, damping 30 | 0.44, 1.0 | `Nav.tsx` |
| Magnetic button pull | stiffness 220, damping 16, mass 0.6 | 0.33, 0.70 | `Magnetic.tsx` |

Set rows enter from `opacity 0, y +10, scale 0.95` and leave to `opacity 0, scale 0.95`.

## Timed curves

Standard ease is `cubic-bezier(0.16, 1, 0.3, 1)`: fast out, long settle.
SwiftUI: `.timingCurve(0.16, 1, 0.3, 1, duration: d)`.

| Use | Duration | Curve | Details |
| --- | --- | --- | --- |
| Reveal on scroll into view | 1.0 s | standard | from `opacity 0, y +20`; once; triggers 60 px before visible (`Reveal.tsx`) |
| Wordmark letters in | 1.4 s | standard | from `opacity 0, blur 14 px`, x offset s −60, p −40, t +40, r +60; delays s 0.15, p 0.25, t 0.25, r 0.35 s (`Wordmark.tsx`) |
| Hero lines in | 1.2 s | standard | headline `y +16` delay 0.7; form `y +12` delay 0.9 (`Hero.tsx`) |
| Step change (crossfade) | 0.4 s | standard | in from `y +14`, out to `y −14` (`VoiceDemo.tsx`) |
| Spoken words highlight | 0.2 s each | linear | opacity 0.15 → 1, stagger 0.09 s per word, starts at 0.1 s |
| Reply bubble after words | default | — | from `opacity 0, x −10`, delay `0.25 + words × 0.09` s |
| Value changed | 1.2 s | linear | colour lime `#B4F22E` → white |
| Corrected value | — | — | old value struck through, fades to 40% opacity |
| Menu open | 0.35 s | standard | items stagger `0.05 + i × 0.04` s (`Nav.tsx`) |
| Disclosure (FAQ) | 0.35 s body, 0.3 s chevron | standard | chevron rotates 180° |
| Press | instant | — | scale 0.97 |
| Rest timer ring | 6 s demo (real: rest length) | linear | stroke from full to 15% |
| Loading spinner | 0.8 s per turn | linear | 2 px ring, black 30% with black top |

## Loops

Keep loops to things that are actually live (listening, resting). Turn all of them off with
Reduce Motion.

- **Listening waveform** (`VoiceDemo.tsx`): 7 bars, 2 pt wide, 2 pt gap, 16 pt tall, lime.
  Peak heights `[0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.8]`. Each bar goes 40% → 100% → 40% of its peak,
  ease-in-out, period `0.8 + i × 0.07` s, so they drift out of phase.
- **Mic ring while listening** (`VoicePlayground.tsx`): 1 pt lime ring grows scale 1 → 1.6 while fading 0.8 → 0, 1.4 s, ease-out, repeat.
- **Floating bubble art** (`FloatingBubble.tsx`): floats y 0 → −10 → 0 pt, 6 s ease-in-out loop.

## Liquid glass

On iOS 26+, use the system material: `glassEffect()` (with `.interactive()` on controls).
Below that, use `.ultraThinMaterial` plus the rim. What the web material is, so the fallback
can match (`globals.css`, `LiquidGlass.tsx`):

- Fill: white 3.5%. Backdrop: blur 18 px, saturation 170%.
- Rim, as inner shadows:
  - 0.5 px white ring at 22%
  - top-left highlight: offset (1.5, 1.5), blur 1, spread −1, white 55%
  - bottom-right highlight: offset (−1, −1), blur 1, spread −0.5, white 18%
  - inner glow 24 px, white 4%
- Drop shadow: y 12, blur 40, spread −12, black 60%.
- Sheen: vertical gradient white 7% at top → clear at 55%.
- Edge refraction (Chromium only): the backdrop is displaced inward near the edge.
  Bezel 22 px (18 on pills), strength 46 px, smoothstep falloff `t²(3 − 2t)` where `t = 1 − d / bezel`
  and `d` is the distance from the edge. After displacement: blur 1.5 px, saturate 1.6,
  brightness 1.08. The system glass already does this, so only port it if you build a fallback.

Radii: pills 999, cards 24–36, set rows 12, phone frame 48.

## The bubble

Assets in `docs/design/assets/` and `apps/web/public/`:

- `assets/spotr-bubble.usdz`: the 3D model (Bubble, Earbud, EarbudGrille, Dumbbell) for
  RealityKit / SceneKit. Exported from `apps/web/public/models/spotr.glb`. The glass material
  in USDZ is a plain transmissive one; for the look on the site, use the material values below.
- `apps/web/public/render/bubble.png`: photoreal Cycles render on black. Use it where the
  bubble doesn't need to move (launch, onboarding first screen). Blend with screen/plus-lighter
  over black.

Materials (`GlassScene.tsx`):

- Shell: transmission 1, thickness 0.22, IOR 1.12, roughness 0, clearcoat 1, chromatic
  aberration 0.04.
- Earbud: `#F6F6F3`, roughness 0.24, clearcoat 1, clearcoat roughness 0.1.
- Grille: `#0B0B0B`, roughness 0.55.
- Dumbbell: lime `#B4F22E`, emissive lime at 0.45, roughness 0.22, clearcoat 0.8.
- Model sits rotated x 0.06, y −0.22 rad. Camera fov 30°, z 7.4. ACES tone mapping, exposure 1.05.
- Lighting: key strip top-left, fill strip left, dim strip right, a lime soft light bottom-right.
  Behind the bubble, a soft lime radial glow (the glass needs something to refract).

Rim shader. White on the top-left edge, lime on the bottom-right, drawn additively on a copy of
the shell scaled 1.004, no depth write. GLSL as shipped:

```glsl
float facing = clamp(dot(vNormal, vView), 0.0, 1.0);
float rim = pow(1.0 - facing, 3.2);
float lime = smoothstep(-0.1, 0.75, dot(vNormal, normalize(vec3(0.75, -0.65, 0.1))));
float key = smoothstep(0.2, 0.9, dot(vNormal, normalize(vec3(-0.6, 0.75, 0.3))));
vec3 col = mix(vec3(1.0) * (0.35 + 0.9 * key), vec3(0.71, 0.95, 0.18) * 1.6, lime);
float a = rim * (0.55 + 0.9 * max(key, lime));
gl_FragColor = vec4(col * a, a);
```

`vNormal` and `vView` are view-space normal and direction to the camera. Untested SceneKit
port: put the same body in a `.fragment` shader modifier, using `_surface.normal` and
`_surface.view`, writing `_output.color = float4(col * a, a);`. Set the material's
`blendMode = .add` and `writesToDepthBuffer = false`.

Motion (`GlassScene.tsx`). The web uses `damp(current, target, λ, dt)`, an exponential follow:
`current += (target − current) × (1 − e^(−λ·dt))`. Time constant is `1/λ`.

| Behaviour | Value |
| --- | --- |
| Entrance (drop-in) | scale `1 − e^(−4.5t) · cos(11t)`; squash x `×(1 + 0.15·(1 − s))`, y `×(1 − 0.15·(1 − s))`. Equivalent spring: stiffness 141, damping 9 (response 0.53, dampingFraction 0.38) |
| Tilt toward touch | yaw `pointerX × 0.2` rad (±11.5°), pitch `−pointerY × 0.12` rad (±6.9°), λ 2.2 (≈0.45 s) |
| Idle sway | yaw `+ sin(0.45t) × 0.04` rad |
| Bob | y `sin(0.8t) × 0.04 × size` |
| Contents drift | earbud + dumbbell roll `sin(0.7t) × 0.04` rad, y `sin(1.2t) × 0.035` |
| Hover | shell scale 1.03 |
| Tap | squash `sin(q·π) × 0.1` on the shell (x, z grow; y shrinks), `q` from 1 → 0 at λ 5; dumbbell one full turn about x, from 1 → 0 at λ 2.4 |
| Scroll (hero only) | turns up to yaw 0.5, pitch 0.25 rad, never far enough to show the back of the earbud |

With Reduce Motion: no tilt, sway, bob, drift or entrance spring. The bubble just appears.

## Vectors

- `assets/wordmark-slot.svg`: the wordmark with the gap where the bubble goes. White s, p, t;
  lime r. ViewBox 1257 × 420; the gap is x 539–869 (330 wide). Place the bubble (render or 3D)
  centred in the gap at about 94% of its width.
- `assets/letter-{s,p,t,r}.svg`: each letter on its own, full 420 height so baselines line up.
  Used for the split entrance.
- `apps/web/public/brand/app-icon.png`: 350 × 350 app icon artwork (the favicon and touch icon are made from it in `src/app/`). Too small for the App Store icon (1024 needed).
- `apps/web/public/render/bubble-hero.webp`: 1200 × 1200 still of the live 3D bubble on black (bubble ≈ 77% of the width). Use with screen blending. This is what phones see in the hero.

There are no Lottie files. Every animation on the site is code, so it's listed above instead.
