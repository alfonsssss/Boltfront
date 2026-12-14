# Style change: Boltfront as a sister game to Avalanche Launch

Reference (read-only): Avalanche Launch `src/models.ts` (buildRider, buildSled), `src/gfx.ts` (rimMaterial, addOutline, makeSnowMaterial, Post), `src/style.css`.
Before shots: `shots/style-before/` (tools/visual.cjs) and `shots/style-before/robots/` (tools/robots.cjs).

## Phase 1 – style foundation (done)
- `src/style3d.ts`: ported rimMaterial (Lambert + fresnel rim, x1.12 lift) with a soft cartoon light ramp (wrap lighting, 3 gentle steps replacing Lambert's N.L),
  addOutline (inverted hull, thickness scaled with distance, works for skinned meshes), mergeSmooth (+ custom per-part attributes), mat, rbox, sph/cap/cyl/tor/tube helpers, `solid()`.
- Decision: outlines are clipped in the vertex shader beyond 45 m (OUTLINE_FAR) instead of toggling meshes per frame: zero CPU cost, far objects keep only the rim light.
- Light: warm sun + cool blue/lilac hemisphere ground colour in every weather; rim light takes the sun colour per weather (STYLE.uSun).
- Grade: saturation 1.05 -> 1.16 and a soft highlight shoulder so nothing blows out.
- Storm Night: moonlight 1.25 -> 2.1, ambient 0.75 -> 1.35 (lilac), sky/haze lifted, exposure 1.15 -> 1.5, lightning kept as accent.
- Test: `tools/style1.cjs` (box, ball, capsule per weather).
