# Neon Rain

A browser 3D driving game: one yellow wide-body coupe, one straight rain-soaked street at night, twelve neon gates, and a live switch between a plain low-poly build and a six-effect cinematic pipeline. On a phone you can steer by tilting the device.

The **Cinematic** look is tuned to a moody Tokyo-style night: a deep navy sky, tall narrow buildings packed close on both sides, dense vertical signboards in warm white, red, amber, and cyan, red overhead traffic signals, cables and receding street lamps, and a soaked mirror road with vertical light smears, puddles, mist, and a teal/amber filmic grade. The car is a low, wide yellow coupe with a black hood and roof centre, a large swan-neck rear wing, black arches and wheels, a segmented red LED tail bar, quad exhausts, a door number, and blue-white underglow.

**Play live:** https://aryansharoragt-crypto.github.io/neon-rain/  
**Source:** https://github.com/aryansharoragt-crypto/neon-rain  
(Works on desktop and phone browsers. Open in landscape on a phone for the widest view.)

![Title screen](docs/title.jpg)

| Cinematic view | Basic view |
| --- | --- |
| ![Cinematic gameplay](docs/cinematic.jpg) | ![Basic gameplay](docs/basic.jpg) |

The same street, camera, and car placement in both shots. In Basic view the coupe and buildings use flat materials, the road is matte grey, and all six effects are bypassed. Press **V** (or the VIEW pill) to switch instantly.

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

**Touch controls:** on-screen **GAS**, **BRAKE**, **◀ ▶**, **DRIFT**, and **NITRO** buttons appear automatically on touch devices, or with `?touch=1`. The gas and nitro buttons can be held together. On a phone you can also steer by tilting, and a **TILT** chip above the pedals opens the tilt settings. The on-screen arrows always work as a fallback.

**After a run:** choose **Drive Again** for a new gate layout, or **Free Roam** for no timer and no gates. The title screen also has a view toggle, so you can compare Basic and Cinematic before starting.

## Tilt steering on a phone

Tilt steering turns the car when you lean the phone left or right. It is on by default on phones and never runs on desktop: keyboard controls are unchanged.

- **iPhone, first time:** tap **START ENGINE**. When Safari asks for motion access, tap **Allow**. Tilt starts on the first reading, and that grip becomes straight ahead. If you tap **Don't Allow**, the game shows a short line saying tilt is off and the on-screen arrows still work. To try again, open **TILT** and flip the switch on, or allow **Settings → Safari → Motion & Orientation Access** and then turn tilt on.
- **Android:** tilt starts automatically; no permission prompt is needed.
- **No motion support:** the tilt panel says so, and the arrows stay available.

**Tune it:** open **TILT** from the title screen, the pause card, or the in-game **TILT** chip.

- **Tilt steering** switch: turns tilt off or on.
- **Sensitivity** slider (0.5× to 1.5×): 1.0× reaches full lock at about 20° of tilt.
- **CENTRE**: sets the current hold angle as straight ahead. Use it after you change your grip.
- The marker in the bar shows the smoothed steering value. It stays in the middle inside the dead zone so the car does not drift when the phone is held steady.

Tilt on/off and sensitivity are saved in `localStorage`. The curve is: read `deviceorientation` (`gamma` in portrait, blended with `beta` for landscape using the screen angle), subtract the zero point, ignore a ±0.05 dead zone (about 4.5°), ramp to full lock over 0.24, multiply by sensitivity, clamp to ±1, then smooth each frame. Keys and the on-screen steer buttons take priority over tilt whenever they are held.

![Tilt settings panel](docs/tilt.jpg)

## The six upgrades

| # | Upgrade | What it does in Neon Rain | What is approximated |
| --- | --- | --- | --- |
| 1 | **Procedural instancing** | One `InstancedMesh` draws the whole street of building blocks (six to eleven metre frontages, 18–59 m tall in a narrow canyon) in three rows per side. Sign quads, sign boxes, lamps, lamp cones, glow points, and overhead cables are also instanced. A seeded generator places them, so the run is always the same street, but gate lanes are reshuffled. | Buildings are boxes with procedural window shaders, not hand-modelled architecture. |
| 2 | **PBR textures** | CC0 1K photo maps from Poly Haven drive brick, painted concrete, rust, asphalt, and normal/roughness detail. The road uses normal + roughness maps; the car uses `MeshPhysicalMaterial` clearcoat paint, dark glass, alloy wheels, and chrome details, with a canvas-drawn LED tail texture and door number. | Textures are tiled and tinted procedurally. Buildings use a custom shader that combines PBR maps with procedural windows, not a full glTF asset set. |
| 3 | **Planar reflections** | A second camera is mirrored across the road plane and renders the street to a half-resolution render target (capped at 640×360). The road shader projects that image with puddle masks, fresnel, four-tap vertical smear, and wheel-rut streaks. The car, signs, lamps, signals, and gates all reflect. | It is a mirrored planar camera, not screen-space reflections. Only the road plane reflects; objects below the plane and off-screen geometry are not handled specially. |
| 4 | **Emissive bloom** | Signs use an HDR atlas shader with painted light-box panels and flicker. Lit windows, warm shopfronts, gate rings, lamp strips, red signals, and the car's LED bar and exhaust rings push past white and bleed through `UnrealBloomPass` (strength 0.4, radius 0.6, threshold 0.95). | Sign artwork is drawn to canvas with the bundled kanji font and abstract symbols. It is decoration, not real shop names. |
| 5 | **Volumetric light** | A post pass reconstructs world position from depth and adds single-scattered airlight halos around up to 12 nearby lights (lamps, signs, headlights, next gate). Additive cone meshes add visible shafts under the lamps, and a depth-hazed fog layer sits on top of the scene fog. | This is an analytic single-scattering approximation with no shadow occlusion or raymarching, so light halos can pass through solid geometry. |
| 6 | **Color grading** | The final pass applies exposure, ACES filmic tonemapping, teal/cyan shadows and amber highlights, a stronger S-curve for deep night blacks, softer saturation, a mild four-tap lens softness, stronger vignette, film grain, light chromatic aberration, and speed-based radial blur. | It is a hand-tuned look, not a LUT or physically based camera model. |

In **Basic** view, the pipeline is bypassed: buildings are flat beige blocks lit by neutral ambient light, the car swaps to flat yellow and black materials, the road is matte grey with flat painted lines, signs lose HDR gain/flicker/bloom, rain, fog, reflections, grade, cones, and cables are off, and the renderer draws straight to the canvas. The effects panel (`EFFECTS` / `E`) lists all six and flips them to OFF.

![Effects panel](docs/effects-panel.jpg)

## Phone layout

On touch screens the HUD moves under the top bar in portrait so the speedometer never sits under the steering buttons. Landscape keeps the speedometer between the two control clusters. The **TILT**, **DRIFT**, and **NITRO** chips sit above the pedals on the right, with the steer arrows on the left. The tilt panel switches to a compact layout in short landscape view. The tilt panel screenshot above was captured at 1024×659 with the touch UI forced on (`?touch=1`).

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

> Note for maintainers: GitHub Pages serves this project from `/neon-rain/`. Use the normal `npm run build` (base `/neon-rain/`) for `dist/`. A build with `--base=./` is only for throwing a quick preview on a root-hosted site and must not be committed as the Pages build.

### URL switches

- `?view=basic` — start in Basic view.
- `?touch=1` — force the touch controls and tilt UI on a desktop browser.
- `?fixed=1` — disable the automatic quality governor (used for testing).

### Debug hooks

`window.__shaderErrors` collects any GLSL compile errors. `window.__neon` exposes `state()`, `startRun()`, `enterFreeRoam()`, `setView(bool)`, `teleport(x, z, speed)`, `skipToNextGate()`, `collectGate()`, `setTime(t)`, `finish(cleared)`, and `three` (scene, camera, renderer, pipeline, city, car).

Tilt testing hooks live on `window.__neon.tilt`: `state()`, `map(beta, gamma, angle)`, `feed(beta, gamma, angle)` (simulates a sensor reading), `enable()`, `disable()`, `calibrate()`, `setSensitivity(v)`, `open()`, and `close()`. With the touch UI on, real `deviceorientation` events dispatched on `window` also drive steering.

## Performance

- One draw call for the whole instanced building street, one each for the sign quads, and one each for sign body boxes, lamps, glow points, and cones.
- The chase render runs at capped device pixel ratio: 1.5 max on desktop, 1.0 max on phones. The mirror target is half resolution with a 640×360 cap.
- On phones (or small screens), MSAA is off, the rain line count drops from 2,000 to 1,100, and the renderer starts at a lower pixel ratio.
- The quality governor watches frame time during play. If Cinematic view runs below 40 FPS, it lowers the render resolution step by step (to 0.8 on desktop, 0.65 on phones) and shows a short notice.
- Mobile detection uses `(pointer: coarse)`, small touch screens, or `?touch=1`.

**What was measured:** builds, shader compilation, gameplay logic, and tilt steering were tested in a cloud browser at 1024×659. Tilt was driven by real dispatched `deviceorientation` events and the debug `feed` hook, including the dead zone, both tilt directions, sensitivity, centre, key priority, button fallback, tilt off, and a mocked permission denial. Phone frames at 390×844 and 844×390 were tested for the earlier layout; the new **TILT** chip was checked by layout math and fits without overlap. Real frame rate and physical tilt on an iPhone or Android phone were **not** measured. The cloud browser runs without a real phone GPU and runs slowly, so treat its timing as a logic test only. On those devices, the governor and capped pixel ratio are the fallbacks; if Cinematic is too heavy, the Basic toggle always works.

## Project layout

```
index.html            HUD, title, pause, result, FX panel, tilt panel, touch controls
src/main.ts           Boot, input, arcade car physics, run flow, HUD, camera, quality governor
src/render.ts         EffectComposer chain, planar MirrorPass, environment capture, adaptive size
src/shaders.ts        Building/sign/road/sky/light-cone/volumetric/grade/rain shaders
src/city.ts           Seeded instanced city, signs, lamps, gates, volumetric light list
src/car.ts            Procedural yellow wide-body coupe, swan-neck wing, LED bar, underglow, wheels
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

- **Not photorealism or a pixel-exact copy.** The scene is a stylised procedural street with strong lighting and post effects, pushed toward the reel frames (deep navy night, dense warm vertical signs, red signals, wet mirror road, mist, low wide yellow coupe). It will not match the rendered reel frame for frame.
- **Tilt steering was not tried on a physical phone.** The steering curve and event handling were verified with simulated `deviceorientation` events in the cloud browser, and the iOS permission denial text was verified with a mocked denial. The real iOS permission sheet, the landscape tilt sign on a real handset, and sensor noise/rate still need a quick check on the user's iPhone.
- **Volumetric fog is analytic**, not ray-marched, so halos are not blocked by walls. Lamp light shafts are cone meshes, not simulated beams.
- **Reflections only cover the flat road plane** and only what the mirrored camera sees.
- **No traffic, pedestrians, or collisions with other cars.** The challenge is the clock and lane changes through the gates.
- **Touch controls were tested with synthetic pointer events** in phone-sized frames, not on a physical iPhone. The on-screen steer buttons were re-tested with a synthetic hold while tilt was off.
- **Real-device performance is unmeasured.** Phones default to a lighter pipeline and the governor lowers resolution if needed, but a slow device may still need Basic view.
- **The phone test harness is not shipped.** It was removed from `public/` before the Pages build.
