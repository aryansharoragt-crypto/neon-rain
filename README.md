# Neon Rain

A browser 3D driving game: one yellow coupe, one straight rain-soaked street at night, twelve neon gates, and a live switch between a plain low-poly build and a six-effect cinematic pipeline.

**Play live:** https://aryansharoragt-crypto.github.io/neon-rain/  
**Source:** https://github.com/aryansharoragt-crypto/neon-rain  
(Works on desktop and phone browsers. Open in landscape on a phone for the widest view.)

![Title screen](docs/title.jpg)

| Cinematic view | Basic view |
| --- | --- |
| ![Cinematic gameplay](docs/cinematic.jpg) | ![Basic gameplay](docs/basic.jpg) |

The same street, camera, and car in both shots. Press **V** (or the VIEW pill) to switch instantly.

## How to play

**Goal:** beat the clock through 12 glowing neon gates. Each gate adds **+7 seconds**, adds score, and refills some nitro. A run starts with 40 seconds. If time reaches zero, the run ends. Clear all 12 gates to finish the run. Your best score is saved in `localStorage`.

| Action | Keyboard |
| --- | --- |
| Gas | `W` or `↑` |
| Brake / reverse | `S` or `↓` |
| Steer | `A` / `D` or `←` / `→` |
| Handbrake (drift) | `Space` |
| Nitro boost (needs gas) | `Shift` or `N` |
| Toggle Basic / Cinematic | `V` |
| Open the six-effect list | `E` |
| Put the car back in its lane | `R` |
| Pause | `P` or `Esc` |
| Mute | `M` |
| Start / restart | `Enter` |

**Touch controls:** on-screen **GAS**, **BRAKE**, **◀ ▶**, **DRIFT**, and **NITRO** buttons appear automatically on touch devices, or with `?touch=1`. The gas and nitro buttons can be held together.

**After a run:** choose **Drive Again** for a new gate layout, or **Free Roam** for no timer and no gates. The title screen also has a view toggle, so you can compare Basic and Cinematic before starting.

## The six upgrades

| # | Upgrade | What it does in Neon Rain | What is approximated |
| --- | --- | --- | --- |
| 1 | **Procedural instancing** | One `InstancedMesh` draws 655 building blocks in three rows on each side of the street. Signs, sign boxes, street lamps, glow points, and lamp cones are also instanced. A seeded generator places them, so the run is always the same street, but gate lanes are reshuffled. | Buildings are boxes with inset roof caps, not hand-modelled architecture. |
| 2 | **PBR textures** | CC0 1K photo maps from Poly Haven drive brick, painted concrete, rust, asphalt, and normal/roughness detail. The road uses normal + roughness maps; the car uses `MeshPhysicalMaterial` clearcoat paint, bronze rims, and glass. | Textures are tiled and tinted procedurally. Buildings use a custom shader that combines PBR maps with procedural windows, not a full glTF asset set. |
| 3 | **Planar reflections** | A second camera is mirrored across the road plane and renders the street to a half-resolution render target (capped at 640×360). The road shader projects that image with puddle masks, fresnel, roughness blur, and wheel-rut streaks. The car, signs, lamps, and gates all reflect. | It is a mirrored planar camera, not screen-space reflections. Only the road plane reflects; objects below the plane and off-screen geometry are not handled specially. |
| 4 | **Emissive bloom** | Neon signs use an HDR atlas shader with flicker. Lit windows, shopfronts, gate rings, lamp strips, and the car's lights push past white and bleed through `UnrealBloomPass` (strength 0.6, radius 0.65, threshold 0.95). | Neon sign artwork is drawn to canvas with Japanese-style text and abstract symbols. It is decoration, not real shop names. |
| 5 | **Volumetric light** | A post pass reconstructs world position from depth and adds single-scattered airlight halos around up to 12 nearby lights (lamps, signs, headlights, next gate). Additive cone meshes add visible shafts under the lamps, and a depth-hazed fog layer sits on top of the scene fog. | This is an analytic single-scattering approximation with no shadow occlusion or raymarching, so light halos can pass through solid geometry. |
| 6 | **Color grading** | The final pass applies exposure, ACES filmic tonemapping, teal shadows and warm highlights, an S-curve for deeper blacks, a saturation lift, vignette, film grain, chromatic aberration, and speed-based radial blur. | It is a hand-tuned look, not a LUT or physically based camera model. |

In **Basic** view, the pipeline is bypassed: buildings are flat coloured blocks lit by brighter ambient light, the road is matte grey with flat painted lines, signs lose HDR gain/flicker/bloom, rain, fog, reflections, and the grade pass are off, and the renderer draws straight to the canvas. The effects panel (`EFFECTS` / `E`) lists all six and flips them to OFF.

![Effects panel](docs/effects-panel.jpg)

## Phone layout

![Phone layouts](docs/mobile.jpg)

Left: 390×844 portrait. Right: 844×390 landscape. These are real viewport sizes captured during testing. The HUD moves under the top bar in portrait so the speedometer never sits under the steering buttons. Landscape keeps the speedometer between the two control clusters.

## Run it locally

Needs Node 20.19+ (or 22.12+) for Vite 8.

```bash
npm install
npm run dev      # http://localhost:3006/neon-rain/
npm run build    # type check + production build into dist/
npm run preview  # serve the production build on port 3006/neon-rain/
```

`vite.config.ts` sets `base: '/neon-rain/'`, matching the GitHub Pages project-site URL. `src/textures.ts` also builds its texture URLs from Vite's base, so the game runs from that subpath in both dev and production. All runtime assets are served from the repo itself; the game does not use Freebuff hosting.

### Redeploy

GitHub Pages is served from GitHub Actions (workflow file: `.github/workflows/deploy.yml`). The workflow runs `npm ci`, `npm run build`, and deploys `dist/` with `actions/deploy-pages`.

- **Redeploy after a change:** push to `main`. The workflow rebuilds and publishes `dist/`.
- **Run it by hand:** open the repo's **Actions** tab, pick **Deploy to GitHub Pages**, and click **Run workflow**.
- **One-time repo setting:** in **Settings → Pages**, set **Source** to **GitHub Actions** if it is not already set.

The built output is also committed in `dist/` so the served files are in the repo. If you change the source, rebuild (`npm run build`) before pushing so the committed `dist/` matches what the workflow deploys.

### URL switches

- `?view=basic` — start in Basic view.
- `?touch=1` — force the touch controls on a desktop browser.
- `?fixed=1` — disable the automatic quality governor (used for testing).

### Debug hooks

`window.__shaderErrors` collects any GLSL compile errors. `window.__neon` exposes `state()`, `startRun()`, `enterFreeRoam()`, `setView(bool)`, `teleport(x, z, speed)`, `skipToNextGate()`, `collectGate()`, `setTime(t)`, `finish(cleared)`, and `three` (scene, camera, renderer, pipeline, city, car).

## Performance

- One draw call for the 655 buildings, one each for the sign quads, and one each for body boxes, lamps, glow points, and cones.
- The chase render runs at capped device pixel ratio: 1.5 max on desktop, 1.0 max on phones. The mirror target is half resolution with a 640×360 cap.
- On phones (or small screens), MSAA is off, the rain line count drops from 3,600 to 1,700, and the renderer starts at a lower pixel ratio.
- The quality governor watches frame time during play. If Cinematic view runs below 40 FPS, it lowers the render resolution step by step (to 0.8 on desktop, 0.65 on phones) and shows a short notice.
- Mobile detection uses `(pointer: coarse)`, small touch screens, or `?touch=1`.

**What was measured:** builds, shader compilation, and gameplay logic were tested in a cloud browser at 1024×659 and in phone-sized frames at 390×844 and 844×390. Real frame rate on an iPhone and on a 16 GB Windows laptop in Microsoft Edge was **not** measured. The cloud browser runs without a real phone GPU and runs slowly, so treat its timing as a logic test only. On those devices, the governor and capped pixel ratio are the fallbacks; if Cinematic is too heavy, the Basic toggle always works.

## Project layout

```
index.html            HUD, title, pause, result, FX panel, touch controls
src/main.ts           Boot, input, arcade car physics, run flow, HUD, camera, quality governor
src/render.ts         EffectComposer chain, planar MirrorPass, environment capture, adaptive size
src/shaders.ts        Building/sign/road/sky/light-cone/volumetric/grade/rain shaders
src/city.ts           Seeded instanced city, signs, lamps, gates, volumetric light list
src/car.ts            Procedural yellow coupe, wheels, lights, sprites, contact shadow
src/textures.ts       Texture loading and canvas-drawn sign atlases
src/audio.ts          WebAudio engine, rain, and gate chimes (no audio files)
src/config.ts         Shared constants
src/style.css         Layout, HUD, overlays, touch controls, responsive rules
public/textures/      Twelve CC0 Poly Haven JPG maps
public/fonts/         Two subset WOFF2 fonts for sign and display text
.github/workflows/deploy.yml  GitHub Pages workflow: build and deploy dist/
.gitignore            Keeps node_modules and temp files out of git
dist/                 Committed production build served by GitHub Pages
```

## Credits and licenses

| Item | Source | License |
| --- | --- | --- |
| Three.js 0.188.0 | https://threejs.org | MIT |
| Vite 8.4.6 | https://vite.dev | MIT |
| TypeScript 7.1.2 | https://www.typescriptlang.org | Apache-2.0 |
| Asphalt 02 (`asphalt_02`) | Poly Haven, https://polyhaven.com/a/asphalt_02 | CC0 |
| Brick Wall 001 (`brick_wall_001`) | Poly Haven, https://polyhaven.com/a/brick_wall_001 | CC0 |
| Painted Concrete 02 (`painted_concrete_02`) | Poly Haven, https://polyhaven.com/a/painted_concrete_02 | CC0 |
| Rusty Metal (`rusty_metal`) | Poly Haven, https://polyhaven.com/a/rusty_metal | CC0 |
| Dela Gothic One (subset, sign glyphs) | Google Fonts, https://fonts.google.com/specimen/Dela+Gothic+One | SIL OFL 1.1 |
| Bebas Neue (subset, display/UI) | Google Fonts, https://fonts.google.com/specimen/Bebas+Neue | SIL OFL 1.1 |

All other geometry, sign artwork, sky, particle effects, and sound are generated at runtime by the code in this repository. No models, audio files, or HDRIs are shipped. The repo is at https://github.com/aryansharoragt-crypto/neon-rain and the live site is https://aryansharoragt-crypto.github.io/neon-rain/.

## Research before building

Before writing the game, three free open-source driving projects were cloned and reviewed:

- **Midnight Grid** — https://github.com/mikenevermiss/midnight-grid (MIT). Single-file open-world city driver with procedural assets.
- **Raijin Run** — https://github.com/monleru/raijin-run (MIT).
- **Neon Meridian** — https://github.com/underlying-principle/neon_meridian. TypeScript + Three.js night-city racer with a planar mirror and bloom.

None of them shipped the exact Basic-vs-Cinematic switch of the same scene, and the first two are large open-world sandboxes. Neon Rain was therefore built fresh on Three.js, taking the planar-mirror and bloom ideas as reference from Neon Meridian. **No code or assets from those three repositories are included in the build.** Their folders were only kept outside the project during review.

## Known limitations

- **Not photorealism.** The scene is a stylised low-poly street with strong lighting and post effects. Cars, buildings, and signs are procedural. It will not match the rendered reel frame for frame.
- **Volumetric fog is analytic**, not ray-marched, so halos are not blocked by walls. Lamp light shafts are cone meshes, not simulated beams.
- **Reflections only cover the flat road plane** and only what the mirrored camera sees.
- **No traffic, pedestrians, or collisions with other cars.** The challenge is the clock and lane changes through the gates.
- **Touch controls were tested with synthetic pointer events** in phone-sized frames, not on a physical iPhone.
- **Real-device performance is unmeasured.** Phones default to a lighter pipeline and the governor lowers resolution if needed, but a slow device may still need Basic view.
- **The phone test harness is not shipped.** It was removed from `public/` before the Pages build.
