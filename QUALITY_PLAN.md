# Squad Assault: quality plan (December 2026)

CrazyGames rejected the game for "overall quality". This file holds the decisions of the overhaul. Older plans
(VISUAL_PLAN.md, STYLE_PLAN.md, GAMEPLAY_PLAN.md) describe earlier versions; where they differ, this file wins.

## Phase 0: the look, "weathered" (style A, picked by Alfons)

Three directions were rendered: A weathered (textured, real proportions, warm light), B clean low-poly, C graphic ink.
A was chosen: buildings and soldiers look like a real place, and it is the furthest from the old toy look.

**Rules for everything in the game (maps, soldiers, weapons, vehicles, effects, menus)**
- No drawn outlines, no cartoon light steps, no toy colours. `addOutline` is switched off in `style3d.ts`.
- Grown-up proportions. Callsigns (Viking, Hawk, Ghost), no food or pet names. No medieval towers, no spaceships.
- Worn surfaces: chipped plaster, rust, bleached planks. All surfaces come from ONE strip of 16 textures
  (`public/textures/surfaces.webp`, made by `tools/blender/textures.py`), tinted per piece.

| | colour |
|---|---|
| Plaster | #e2d4b8, #d9a978, #cf9c7c |
| Stone, concrete | #b3a283, #a9a79c |
| Roof tiles | #c96a45 |
| Shutters, metal | #2f7f78, #4a5a5f, #3a3d42 |
| Containers | #b5523a #3f7f86 #d9a441 #5d6f7a #7f8a56 |
| Wood | bleached brown, desaturated in `kit.ts` |
| Tide (you) | #22b8c4 on dark grey-blue #3b4a56 |
| Ember (enemy) | #f0702a on dark brown #4a3a30 |

- Light: clear late afternoon. Warm low sun (#ffd9a6), pale blue sky, soft warm ground bounce, no purple shadows.
  Each map has its own light (`MAP_LOOK` in `variants.ts`). Night is never picked at random because it hides the map.
- Fonts: Barlow and Barlow Condensed stay (already bundled, easy to read at 800x450).

## Phase 1: Sunset Island, rebuilt from nothing

**Pipeline.** `tools/blender/kit.py` builds 54 modules (houses you can walk through, containers, crane, bridge, bunker,
shipyard...) with a detailed and a simple model each, plus their collision, into `public/models/kit.glb` and `src/kit.json`.
Everything is modelled by our own scripts; nothing is bought or downloaded. `tools/blender/build.sh kit` rebuilds.

**Floor plan** (`src/maps.ts`). Two headquarters, three routes between them:
main road over the bridge, west road through the town and the shipyard, east road past the harbour and the bunker hill.
- A old town: a square with a fountain and stalls, tight corners, stairs and roofs. Close range.
- B container harbour: a maze under a crane. Close and middle range, open lines along the quay.
- C the iron bridge over a dry ravine: long sight line on top, sneaking below. The landmark you see from both bases.
- D shipyard: a hall with a hull on the slip, scaffolding to climb.
- E bunker hill: a concrete bunker with a roof you can stand on, a watch tower. Middle and long range.

**Systems behind it.** `solids.ts` (oriented boxes and ramps: walking, climbing, bullets and sight all use the same shapes),
`nav.ts` (bots walk several floors, three lanes per route), `kit.ts` (all pieces in one draw call with detail levels),
`terrain.ts` (ground levels itself under buildings, painted roads, paving, contact shade), `decor.ts` (trees, grass).

**Why Ember always won: found.** Two faults, neither in the map.
1. Soldiers were handled team by team in the same order every frame, so the second team always knew more. The order now turns around every frame.
2. Bot bullets started at the barrel of the *drawn* soldier. Soldiers far from the camera are not posed, so their bullets
   started in the wrong place and hit walls. The start point is now computed from the soldier itself (`gunPos`).
A completely mirrored test map still gave Ember 21 of 21 before the fix. Afterwards the real island: Tide 11, Ember 10 of 21.

**WAVES** defends a flag that has houses around it (`waves` in the map), with a generator post instead of the old stone towers.

## Test tools
- `node tools/shoot.cjs <dir> <map>`: the same pictures from the same places, with draw calls and triangles.
- `node tools/match.cjs <map> <n>`: whole matches without drawing: winner, kills, time per flag, places where bots get stuck.
- `node tools/modes.cjs <map>`: every game mode for two minutes, page errors.

## Phase 2: the other three maps
Each has its own buildings, floor plan, light and one thing no other map has.
- **Snow Pass**: a frozen lake in the middle with a trawler stuck in the ice. Little grip on the ice (`ice` in the map).
  Log-cabin village, ski station, sawmill, weather station. Snow lies on every roof and upward face (`cap`). Low cold morning light.
- **Canyon Run**: a deep gorge with three rope bridges. Fast but open along the bottom, or up on the edge and across the bridges.
  Mining town, pit head, ore station, powder camp. High hot sun.
- **Volcano Isle**: C stands on a steel deck over a lava lake, reached by four walkways. The lava rises for 16 s of every 66 s
  (`lavaTide`) and burns whoever is down there; a radio message warns. Bots never walk down. Smoky dusk.
- New modules: rope bridge, pit head, saloon, shack, water tower, ore wagon, log pile, steel deck.
- 21 matches per map: Snow 14-7, Canyon 13-8, Volcano 8-13, with even kill counts on all three (within 5 %).
- All four maps stay in the game.

## Phase 3: combat feel
- **Soldiers** (`tools/blender/soldier.py`, `src/soldier.ts`): adult proportions, seven class looks. The pose is computed: feet stand still
  on the ground while they carry the body, knees and elbows bend (IK), both hands stay on the weapon. Run, strafe, sprint, walk with the
  weapon low, crouch, aim, reload (left hand to the magazine, pouch, back), hit reaction away from the shot.
- **Falling**: a small ragdoll with the push of the shot. No blood. The body rests four seconds and fades. Smoke puffs and stars are gone.
- **Drawing**: all soldiers are one draw call, all their weapons another (BatchedMesh with poses in a texture).
- **Weapons**: slimmer, real metal and wood colours, smaller on screen. Reload tips the weapon and shows the hand at work.
- **Vehicles** (`tools/blender/vehicles.py`): buggy, tank, walker, gunship, jet and patrol boat remodelled, worn team paint plus a bright stripe.
- **Effects**: soot and billowing fire in place of round cartoon puffs, smaller muzzle flash.
- Head and body hit areas follow the new bodies; the eye is at 1.72 m.
