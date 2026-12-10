# Boltfront visual upgrade plan

Goal: same game, same identity (low-poly robot war on a sunset island, Chakra Petch, Tide teal vs Ember orange), but a clearly higher visual bar. No gameplay changes: weapons, AI, nav, vehicle physics, capture logic, tickets, controls and hitboxes stay as they are.

Before shots: `shots/before/` (tools/visual.cjs). After shots: `shots/after/`.

1. Rendering and light (main.ts, new gfx.ts)
   - ACES filmic tone mapping, exposure 1.0, sRGB output.
   - Warm orange sun, cool lilac/blue hemisphere fill so shadows read cold.
   - PCFSoftShadowMap, tuned bias/normalBias, shadow camera ±40 m snapped to texels around the player (2048 High, 1024 Medium, 1024 hard shadows Low).
   - Sky shader: sun disc + glow, 2–3 slowly drifting cloud bands, stars fading in high up, horizon haze matched to fog.
   - EffectComposer on Medium/High: selective-looking bloom via high threshold + HDR emissives (muzzle flash, tracers, explosions, team light strips, sun), vignette and colour grade. No composer on Low.
   - Graphics setting Low/Medium/High in battle settings and pause menu, saved.
2. Island (terrain.ts)
   - Terrain shader (onBeforeCompile): sand / dry earth / grass / rock blended per pixel by height, slope and noise; flat-shaded lighting kept, no per-triangle colour jumps.
   - Shoreline: wet sand and animated foam band.
   - Water shader: vertex waves, fresnel, sun glitter, shallow-to-deep colour from a baked height texture.
   - Vegetation: instanced pines, bushes and dry palms with wind sway; instanced grass around points (off on Low).
   - Rocks: lighter sun-facing tops with sand dusting, darker base.
   - Details: pebbles, scattered robot scrap, tyre tracks.
3. Effects: HDR tracers/flashes/explosions so they bloom.

## Result (round 2, sections 3–7)
- **Robots** (robot.ts): chamfered parts, chest plate, shoulder guards, backpack with light strips, antenna light, knee joints. Team armour is the main colour (teal / orange) with light grey secondary; no near-black parts. Glowing visor + light strips (bloom), team rim light, white hit flash, arm recoil, gait sway. Player robot: second antenna light + team cape. Same size, joints and hitboxes (hitboxes are spheres in game.ts, untouched). Models are reused on respawn.
- **Effects** (fx.ts): everything pooled. Two one-draw-call particle systems (additive + soft), crossed-quad glowing tracers in team colour (Rail Lance = blue beam + ring), star muzzle flash per weapon (wide cone for Scatter), 2 muzzle point lights + 1 explosion light, impacts by surface (sparks + instanced metal flakes, dust, water splash), explosions = core flash → fireball → soft smoke → ground shock ring → flakes → scorch mark (8 s), electric arcs for Arc grenades, rocket flame + smoke trail, camera shake by distance.
- **Points/vehicles**: terrain-following glowing ring that fills clockwise in the capturing team's colour, waving cloth flag with team emblem, mast beacon, holographic letter visible through terrain with distance fade, hazard stripes + sandbags + crates on cover walls. Vehicles: chamfered hulls, team panels, headlights/tail lights/light bars, spinning wheels, scrolling tank tracks, exhaust, charred smoking wreck until respawn.
- **Camera/UI**: teammates closer than ~3 m to the camera fade out; controls box shows ~20 s or until moved+shot+captured, then hides behind a "?" button / H key / pause menu; hit marker (yellow head, red kill); damage direction arrow; killfeed with weapon icons and own kills highlighted; team-colour slide-in banners; minimap with pre-rendered terrain + capture progress; full-screen VICTORY/DEFEAT with orbiting camera, counting stats, animated XP bar and confetti; boot screen with Chakra Petch + bolt logo; hover/pressed states on all buttons.
- **Performance**: Low = no shadows/post/grass/point lights, half particles, DPR 1, cheaper sky/terrain/water shaders. Auto-lowers one quality level if FPS < 50 for 3 s. "Reduce motion" turns off camera shake, flashes and banner slides.
- **Checks**: tsc + build pass, no console errors in the 7-view screenshot run, tools/weapons.cjs identical before/after, tools/sim.cjs battles end the same way (~5.5–6 min, ~250–300 kills). Real FPS with 4× CPU throttling could not be measured here (only a software GPU; throttling crashes it). Game logic costs ~0.6 ms/frame with 30 robots per team; in software rendering Low is about one frame step slower than before the upgrade (133 vs 117 ms).
- **Build size**: before 0.59 MB (dist), after 0.69 MB; CrazyGames zip 0.22 MB.
