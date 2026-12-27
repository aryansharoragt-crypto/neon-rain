# Neon Rain

A browser 3D driving game: one yellow wide-body coupe, a rain-soaked neon city at night, three ways to play (Gate Run, Free Roam, Police Chase), live traffic, and a switch between a plain low-poly build and a six-effect cinematic pipeline. On a phone you can steer by tilting the device.

**The city:** five north-south streets and seven east-west streets cross at 31 junctions and wrap 20 blocks. **Neon Ave** is the wide, sign-packed main street. The **ring road** (west, east, north and south) is the fast highway-style loop around the outside. **Cross streets** link the avenues, and four **back alleys** are tight, slower lanes between the blocks. Guardrails close the outside edge of the ring road and red-striped barriers close the dead ends of Neon Ave, so you can see where the world stops. Left-hand traffic everywhere.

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

Pick a mode on the title screen (chips **GATE RUN**, **FREE ROAM**, **POLICE CHASE**; keys `1`, `2`, `3`, or `T` to cycle; the big button reads **START GATE RUN**, **START FREE ROAM**, or **START CHASE**).

- **Gate Run:** beat the clock through 12 glowing neon gates. The route leaves the start on Neon Ave, runs south, loops the ring road clockwise (south, east, north) and comes back up Neon Ave to a last gate near the start. Each gate adds **+7 seconds**, adds score, and refills some nitro. A run starts with 40 seconds. If time reaches zero, the run ends. Clear all 12 gates to finish. Best score is saved in `localStorage`.
- **Free Roam:** no timer and no gates. Drive the city, learn the streets, and run into traffic. The HUD still shows speed and nitro.
- **Police Chase:** start clean at 0 heat. **Speeding** (over about 105 km/h), **running a red light** (entering a junction fast), **hitting a wall**, or **hitting traffic** raises heat from 1 to 5 stars. Each star can bring one police car (up to 4). They chase on the street grid, follow you through sight up to 160 m, ram you, and cut ahead to box you in. Ramming raises your **BUST** meter; being pinned (a unit within about 5.6 m while you are nearly stopped) fills it fast, and a full meter ends the run. **Cool down:** when no unit can see you for 3.2 s the heat starts to fall (0.55 stars/s); out of sight for 5 s and the farthest unit is **shaken off** for a bonus, and after 3.2 s of hiding new units do not spawn. **Payout** grows every second (more at higher heat) and jumps by $250 + $80 per star for each unit shaken off. Hits cost payout too. Your best chase payout is saved in `localStorage`.

**Traffic:** AI cars follow the lanes of every street, turn at junctions, give way to the player, and queue behind same-direction traffic. Parked cars line the kerbs. Cars have white headlights and red tail lights so they read at night. Hitting a moving or parked car or traffic cuts your speed; in Gate Run it costs **1.2 s and 60 score**; in Police Chase it adds heat and costs **$70** (a wall hit adds heat and costs $15). In Free Roam it only slows you.

| Action | Keyboard |
| --- | --- |
| Gas | `W` or `↑` |
| Brake / reverse | `S` or `↓` |
| Steer | `A` / `D` or `←` / `→` |
| Handbrake (drift) | `Space` |
| Nitro boost (needs gas) | `Shift` or `N` |
| Pick a mode on the title screen | `1` Gate Run, `2` Free Roam, `3` Chase, `T` cycles |
| Toggle Basic / Cinematic | `V` |
| Open the six-effect list | `E` |
| Put the car back on the road | `R` |
| Pause | `P` or `Esc` |
| Mute | `M` |
| Start / restart the current mode | `Enter` |

**Touch controls:** on-screen **GAS**, **BRAKE**, **◀ ▶**, **DRIFT**, and **NITRO** buttons appear automatically on touch devices, or with `?touch=1`. The gas and nitro buttons can be held together. On a phone you can also steer by tilting, and a **TILT** chip above the pedals opens the tilt settings. The on-screen arrows always work as a fallback. Mode select is on the title screen and inside the pause card (**CHANGE MODE**); the pause card also has **RESTART RUN**, and the result card has **DRIVE AGAIN**. In phone layouts every one of those buttons is at least 44 px tall, and the top bar keeps only VIEW and pause.

**After a run:** the result card shows **DRIVE AGAIN** (current mode), quick buttons for the other two modes, and **CHANGE MODE**. In a chase result the four lines read **PAYOUT**, **SHAKEN OFF**, **TOP SPEED**, and **BEST CHASE**.

## Tilt steering on a phone

Tilt steering turns the car when you lean the phone left or right. It is on by default on phones and never runs on desktop: keyboard controls are unchanged.

- **iPhone, first time:** tap **START ENGINE**. When Safari asks for motion access, tap **Allow**. Tilt starts on the first reading, and that grip becomes straight ahead. If you tap **Don't Allow**, the game shows a short line saying tilt is off and the on-screen arrows still work. To try again, open **TILT** and flip the switch on, or allow **Settings → Safari → Motion & Orientation Access** and then turn tilt on.
- **Android:** tilt starts automatically; no permission prompt is needed.
- **No motion support:** the tilt panel says so, and the arrows stay available.

**Tune it:** open **TILT** from the title screen, the pause card, or the in-game **TILT** chip.

- **Tilt steering** switch: turns tilt off or on.
- **Sensitivity** slider (0.5× to 1.5×): 1.0× reaches full lock at about 32° of tilt (0.36 tilt units). This is calmer than the first release, where a small lean hit full lock.
- **CENTRE**: sets the current hold angle as straight ahead. Use it after you change your grip.
- The marker in the bar shows the smoothed steering value. It stays in the middle inside the dead zone so the car does not drift when the phone is held steady.

Tilt on/off and sensitivity are saved in `localStorage` (the sensitivity key is `neonRainTiltSens2`, so an old saved value does not carry over). The curve is: read `deviceorientation` (`gamma` in portrait, blended with `beta` for landscape using the screen angle), subtract the zero point, ignore a ±0.05 dead zone (about 4.5°), ramp to full lock over 0.36, multiply by sensitivity, clamp to ±1, then smooth each frame. Keys and the on-screen steer buttons take priority over tilt whenever they are held.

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

On touch screens the HUD moves under the top bar in portrait so the speedometer never sits under the steering buttons. Landscape keeps the speedometer between the two control clusters. The **TILT**, **DRIFT**, and **NITRO** chips sit above the pedals on the right, with the steer arrows on the left. The tilt panel switches to a compact layout in short landscape view. The chase HUD sits under the top bar in portrait and on the left, above the left half, in short landscape so the thumb buttons on the right stay clear. In phone layouts the top bar keeps only the VIEW pill and the pause button (44 px); the effects list is desktop-only. Layout checks at 390×844 and 844×390 found every button at least 44 px, inside the screen, with no overlaps between buttons and no overlap between the chase HUD and the thumb controls.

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

`dist/` is not committed. The workflow builds it fresh from source on every push.

The four largest source files (`src/main.ts`, `src/shaders.ts`, `src/city.ts`, `src/style.css`) are generated: they are stored in `src/parts/<name>/NN.part` and joined in name order by `scripts/assemble.mjs`. `npm run dev`, `npm run build` and `npm run assemble` run that step first, so edit the parts, not the generated files (they are in `.gitignore`).

> Note for maintainers: GitHub Pages serves this project from `/neon-rain/`. Use the normal `npm run build` (base `/neon-rain/`) for `dist/`. A build with `--base=./` is only for throwing a quick preview on a root-hosted site and must not be committed as the Pages build.

### URL switches

- `?view=basic` — start in Basic view.
- `?touch=1` — force the touch controls and tilt UI on a desktop browser.
- `?fixed=1` — disable the automatic quality governor (used for testing).

### Debug hooks

`window.__shaderErrors` collects any GLSL compile errors. `window.__neon` exposes `state()` (includes position, heading, speed, district, mode, run, chase and tilt state), `startRun(mode)`, `enterFreeRoam()`, `enterChase()`, `setView(bool)`, `pause()`, `resume()`, `teleport(x, z, speed, heading)`, `skipToNextGate()`, `collectGate()`, `setTime(t)`, `setHeat(v)`, `setBust(v)`, `bustNow()`, `finish(cleared)`, `step(n, dt)` (advance the simulation without waiting for real frames), `setKeys([...])`, `touch(action, down)`, `pose()`, and `three` (scene, camera, renderer, pipeline, city, car). `__neon.traffic` has `cars()`, `parked()`, `pathOf(i)` and `roadDistance(x, z)`; `__neon.police` has `cops()`, `spawn`, `clear` and helpers.

Tilt testing hooks live on `window.__neon.tilt`: `state()`, `map(beta, gamma, angle)`, `feed(beta, gamma, angle)` (simulates a sensor reading), `enable()`, `disable()`, `calibrate()`, `setSensitivity(v)`, `open()`, and `close()`. With the touch UI on, real `deviceorientation` events dispatched on `window` also drive steering.

## Performance

- One draw call for the whole instanced city of buildings, one each for the sign quads, and one each for sign body boxes, lamps, glow points, cones, traffic signals, guardrails and overhead cables.
- All traffic cars and parked cars are one `InstancedMesh` (22 moving + 16 parked on desktop, 14 + 10 on phones), plus two additive `Points` clouds for headlights and tail lights. Police use four pre-built car groups that are hidden until needed. Traffic and police are hidden on the title screen.
- The chase render runs at capped device pixel ratio: 1.5 max on desktop, 1.0 max on phones. The mirror target is half resolution with a 640×360 cap.
- On phones (or small screens), MSAA is off, the rain line count drops from 2,000 to 1,100, and the renderer starts at a lower pixel ratio.
- The quality governor watches frame time during play. If Cinematic view runs below 40 FPS, it lowers the render resolution step by step (to 0.8 on desktop, 0.65 on phones) and shows a short notice.
- Mobile detection uses `(pointer: coarse)`, small touch screens, or `?touch=1`.

**What was measured:** builds, shader compilation, and gameplay logic were tested in a cloud browser with `__neon.step()`. Traffic was followed for 90 simulated seconds: every car stayed on the road network, average speed stayed around 8 m/s, and cars queued behind a stopped player. The full 12-gate route was driven gate by gate and ended in a WIN result. A chase was run until busted (heat rise, units spawning and ramming, pin, bust result card with PAYOUT / SHAKEN OFF / TOP SPEED / BEST CHASE), and a second chase was hidden from the units (unseen timer, heat cooling, two units shaken off with bonuses, heat back to 0). Screenshots at 1024×640, 390×844 and 844×390 were checked for the title, Neon Ave, the ring road, a chase with units beside the car, Basic view, and the phone chase HUD. Real frame rate and physical tilt on an iPhone or Android phone were **not** measured. The cloud browser has no phone GPU and runs at about 1–2 fps, so its timing is a logic test only. On real devices the governor and capped pixel ratio are the fallbacks; if Cinematic is too heavy, the Basic toggle always works.

## Project layout

```
index.html            HUD, title, pause, result, FX panel, tilt panel, touch controls
src/layout.ts         City layout: streets, blocks, junctions, world edges, gate route, district helper
src/main.ts           Boot, input, arcade car physics, modes, chase rules, run flow, HUD, camera, quality governor
src/render.ts         EffectComposer chain, planar MirrorPass, environment capture, adaptive size
src/shaders.ts        Building/sign/road/sky/light-cone/volumetric/grade/rain shaders (road layout injected as GLSL)
src/city.ts           Seeded instanced city from the layout: blocks, signs, lamps, signals, guardrails, gates, volumetric light list
src/traffic.ts        AI traffic (lane paths, junction turns, yielding), parked cars, headlight and tail light clouds
src/police.ts         Police units: spawn, sight, junction routing, search when sight is lost, ram, box and pin
src/car.ts            Procedural yellow wide-body coupe, swan-neck wing, LED bar, underglow, wheels
src/textures.ts       Texture loading and canvas-drawn sign atlases
src/audio.ts          WebAudio engine, rain, and gate chimes (no audio files)
src/config.ts         Shared constants
src/style.css         Layout, HUD, overlays, touch controls, responsive rules
public/textures/      Twelve CC0 Poly Haven JPG maps
public/fonts/         Two subset WOFF2 fonts for sign and display text
src/parts/            Ordered text parts that assemble into main.ts, shaders.ts, city.ts and style.css
scripts/assemble.mjs  Joins src/parts/<name>/*.part into the generated sources before dev or build
.github/workflows/deploy.yml  GitHub Pages workflow: npm ci, npm run build (assemble + tsc + vite), deploy dist/
.gitignore            Keeps node_modules, generated sources and temp files out of git
dist/                 Build output (not committed; the workflow rebuilds it)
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
- **Traffic and police were checked through the debug step loop and screenshots, not by hand-driving a chase for minutes.** Cars follow fixed lanes and turns; they do not change lanes or avoid parked cars, and they always give way to the player (so a car can wait behind you if you stop in its lane). Police drive straight at the player when they have a clear line and otherwise hop junction to junction along the streets, so they can clip a corner at speed.
- **Chase balance is first-pass:** speeding + red lights can take heat to 5 stars in a few seconds, and outrunning the units on a straight for more than 160 m starts the hide timer. Numbers live in `updateChaseLogic` in `src/main.ts`.
- **Touch controls were tested with synthetic pointer events and layout checks** in phone-sized frames, not on a physical iPhone. The on-screen steer buttons were re-tested with a synthetic hold while tilt was off.
- **Real-device performance is unmeasured.** Phones default to a lighter pipeline with fewer traffic cars and the governor lowers resolution if needed, but a slow device may still need Basic view.
- **The phone test harness is not shipped.** It was removed from `public/` before the Pages build.
