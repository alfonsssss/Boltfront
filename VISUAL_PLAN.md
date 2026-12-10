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
