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

## Phase 4: tempo and fairness
- **First seconds**: two thirds of both teams start 62 m of road from the first flag instead of at the bases. An enemy is in sight after 1 to 4 s.
- **Being hit**: explosions ignored the difficulty and killed the player in one blow. Now they follow it, one blast takes at most 60 of 100 on
  Normal, and cover helps. A beginner (`tools/novice.cjs`: the AI plays the player with less than half the aim) lives 20 to 39 s on average.
- **Down**: a strip at the bottom with one big DEPLOY (also Space), the deploy points and a loadout button. The camera first shows who got you,
  then the deploy point from above. Nothing deploys the player on its own. The squad no longer waits for the player to come back.
- **Fair teams**: 42 bot matches per map: Tide won 17 (Sunset Island), 20 (Snow Pass), 25 (Canyon Run), 20 (Volcano Isle).
  The side that is behind gets its soldiers back up to 35 % sooner, so battles stay close.
- **End**: ticket numbers pulse from 30, final battle, slow motion with one word, then a result screen that leads to the next map.

## Phase 5: interface
- New look for everything: bone text on the picture, dark olive plates only under what is read or pressed, amber for what to press. No outlines.
- In a battle: tickets, flags on the compass, health, ammo, small map. Ability, streak, squad and radio lines show only while they matter.
- Tips are one line at the bottom. New players see PLAY, map, loadout and settings; the rest opens after the first battle.
- Maps are chosen from pictures taken in the game (`public/maps`), weapons from their real models. Touch got an aim button.
- `tools/ui.cjs` takes pictures of every screen, `tools/flow.cjs` clicks through the game as a new player.

## Phase 6: performance
- `tools/perf.cjs`, player's view in a 32 soldier fight, shadows included: 137 to 150 draw calls (worst 202) and 288 000 to 353 000 triangles
  (worst 408 000). Goal: 250 and 500 000. Before the rebuild: about 600 and 1.5 million.
- Models are gzipped in the build (`src/packed.ts`): folder 5.3 MB instead of 9. On a 20 Mbit/s line, without a graphics card, PLAY shows after 8.7 s
  and the battle runs after 12.3 s (`tools/load.cjs`). A computer with a graphics card has to be measured by hand.
- Marked enemies glow red only where something hides them; a teammate's shield and flying debris no longer fill the view.
- Last beginner run (24 battles on Normal): 17 won, 31 s per life, first enemy after 1 to 4.5 s, first kill within 30 s in 20 of 24.
  Goal was about half won: the player's side wins more often than that.

# Development round (after the overhaul)
Spec: weapons, a reason to play again, a fast start, feel. Measured with `tools/serve.mjs` (compresses text like a real host), 20 Mbit/s, no graphics card.

## 1. Clean rematches
- The VICTORY banner had a class that never went away and that the result screen also used. `HUD.reset()` and `newGame()` now clear everything a battle can
  leave behind; `tools/rematch.cjs` plays win, loss, win in all three modes, through NEXT BATTLE and through the menu.

## 2. Fast start
- The page itself is the start menu: plain HTML and a picture from the game (`index.html`, `public/maps/home_*.jpg` from `tools/homeshot.cjs`). PLAY can be
  pressed at once; pressed early it shows a real percentage (`src/breathe.ts`) and the battle starts as soon as it can.
- Downloads, the CrazyGames SDK and the ground of the map run side by side. `tools/split.mjs` cuts the models: the pieces of this map and the weapons
  that are carried first, the rest in the background. Map building pauses every 14 ms, so the page never freezes.
- While the result is read, the next map is built behind a still of the last battle.

Measured on the finished build, same machine, straight after each other (`tools/load.cjs`; no graphics card, so a real computer is faster):

| | before | after |
|---|---|---|
| PLAY can be pressed | 9.7 s | 0.1 s |
| battle runs | 13.8 s | 7.3 to 7.7 s |
| download before the battle | 4.4 MB | 3.7 MB |
| next battle after reading the result | not measured | 0.5 s (up to 3.8 s when pressed at once) |

- The first version of this step lost the surface textures: `prune()` threw away the texture coordinates when the models were split. Earlier, smaller
  numbers came from that mistake. Another slip: from the "pack the weapon files" commit until the final check the built game asked for a soldier file that was
  not there (the dev server hid it). `tools/load.cjs` and `flow.cjs` must run on `dist`, not only on the dev server.

## 3. Weapons
- 27 guns, six gadgets and a spade. The seven invented sci-fi guns are gone; their ids live on in the saves (`rifle` is the AUG, `smg` the P90,
  `scatter` the AA-12, `rail` the M82, `dmr` the VSS, `carbine` the M16A4, `lmg` the RPK). All models: `tools/blender/guns.py`. Numbers: `src/arms.ts`.
- What sets them apart is how they are used, not only the numbers: the AUG stays accurate on the move, the MG3 needs a crouch or something to rest on, the
  VSS and the crossbow give nothing away, the M82 stops vehicles, the double barrel has two shots, the M79 lobs.
- V swings the spade: one hit from behind, two from the front. C crouches (slides when running).
- Smoke really hides: `lineOfSight` stops in it, so bots lose sight as people do. Bots throw it, put down ammo boxes, stick charges to tanks and shoot
  Stingers at aircraft.
- Thrown things never met the ground when they moved less than 1.2 m a frame (`rayHitWorld`); grenades fell through and went off below it. Fixed.
- Time to kill, aimed at the chest with a steady hand, in seconds (shots), `tools/arsenal.cjs`:

| Weapon | 10 m | 30 m | 80 m |
| --- | --- | --- | --- |
| M4A1 | 0.35 s (5.0) | 0.35 s (5.0) | 0.37 s (5.3) |
| AK-47 | 0.30 s (4.0) | 0.30 s (4.0) | 0.37 s (4.7) |
| M16A4 | 0.43 s (4.0) | 0.43 s (4.0) | 0.43 s (4.2) |
| AUG A3 | 0.38 s (5.0) | 0.38 s (5.0) | 0.41 s (5.3) |
| G3 | 0.25 s (3.0) | 0.25 s (3.0) | 0.37 s (4.0) |
| MP5 | 0.37 s (6.0) | 0.44 s (7.0) | 1.67 s (23.1) |
| P90 | 0.33 s (6.0) | 0.53 s (9.0) | 2.11 s (32.6) |
| MAC-10 | 0.25 s (6.0) | 1.07 s (22.4) | 6.18 s (74.7) |
| M870 | 0.58 s (1.7) | 8.11 s (8.5) | - |
| DOUBLE BARREL | 0.09 s (1.4) | - | - |
| AA-12 | 0.41 s (2.8) | - | - |
| M1894 | 0.57 s (2.0) | 0.57 s (2.0) | 1.22 s (3.0) |
| RPK | 0.40 s (5.0) | 0.40 s (5.0) | 0.52 s (6.2) |
| M249 | 0.38 s (6.0) | 0.38 s (6.0) | 0.51 s (7.7) |
| MG3 | 0.26 s (6.0) | 0.26 s (6.0) | 0.28 s (6.3) |
| SVD | 0.57 s (3.0) | 0.57 s (3.0) | 0.86 s (4.0) |
| VSS | 0.40 s (4.0) | 0.40 s (4.0) | 0.46 s (4.5) |
| M24 | 1.25 s (2.0) | 1.50 s (2.2) | 4.69 s (4.2) |
| M82 | 0.00 s (1.0) | 0.16 s (1.2) | 1.29 s (2.3) |
| CROSSBOW | 0.33 s (1.1) | 0.36 s (1.0) | 3.23 s (2.3) |
| M79 | 0.35 s (1.1) | 1.05 s (1.1) | 4.64 s (2.1) |
| M1911 | 0.50 s (4.0) | 0.50 s (4.0) | 6.79 s (23.8) |
| M9 | 0.53 s (5.0) | 0.53 s (5.0) | 2.75 s (16.1) |
| M93R | 0.50 s (6.0) | 0.50 s (6.0) | 5.11 s (29.3) |
| .357 REVOLVER | 0.38 s (2.0) | 0.38 s (2.0) | 2.90 s (5.8) |
| SAWN-OFF | 0.88 s (2.3) | - | - |
| .50 HAND CANNON | 0.45 s (2.0) | 0.45 s (2.0) | 3.55 s (7.1) |

## 4. Something new every battle
- Kills with a weapon earn its sights, grips, magazines and muzzles, last a finish of its own (`ladder` in `src/attach.ts`). The result screen shows
  what was earned, a button to put it on, and how many kills the next one takes.
- Unlocks: something at every rank up to 29, guns and gadgets up to 22. The first six ranks take about a battle each. A save from before keeps all it had.
- Hotel Miramar (asked for by Alfons): two floors indoors, five flags, no vehicles, bots use the stairs, own floor-plan minimap and indoor streaks.
- Arms Race: everyone for themselves, each kill hands you the next gun. Hotel 153 to 263 s. Outdoors 122 to 175 s: shorter than the 3 to 4 minutes aimed for.
- Moments: supply crate, enemy convoy, field gun (`tools/moments.cjs`).

## 5. Feel
- `src/surface.ts` knows what everything is made of: marks, chips, dust and sound differ between stone, wood, metal, cloth, sand, snow. Props break into splinters.
- Rooms echo short, open ground long (`setRoom`). Sounds were measured (`tools/sounds.cjs`), not listened to.
- Double, triple and quad kills within 4.5 s, with bonus XP. Bots change cover, hold fire through smoke and call out what they see.
- Difficulty is set per map (`foe` in `maps.ts`). A simulated beginner on Normal wins 61 of 115 (53 %, aim 45 to 55): island 14/24, snow 13/24, canyon 9/21,
  volcano 9/22, hotel 16/24. Single maps are outside the aim (41 to 67 %), partly chance at 21 to 24 battles each. The first battle ever is on Easy.

## 6. Surface
- Headquarters: vehicle shelters, gate, command post, helicopter pad, signs to the flags. New rocks, built cover instead of loose boxes.
- Mountain sides: the fine grain fades with distance and turned layers, ledges and cracks take over, so the tiles no longer show.
- Menu soldier in full light, holding the gun you look at. New map and menu pictures (`tools/mapcards.cjs`, `tools/homeshot.cjs`).

## Final check
- Three battles in a row (`tools/three.cjs`) and the new player's way (`tools/flow.cjs`) pass. Found on the way and fixed: the next battle began looking at the
  sky, many spawn buttons covered DEPLOY, explosions filled the lens.
- A save from the version before keeps XP, battles, guns and settings.
- Worst in a fight: 192 draw calls and 399 000 triangles (limits 250 and 500 000). Upload folder 7.4 MB, 54 files.
- Not tested: a real graphics card, a human ear, Safari and Edge.

# Sights, vehicles and smoke (22 December 2026, asked for by Alfons)

- **Sights.** Red dot, holo and iron sights sit on a taller mount and closer to the eye (0.17 m, was 0.30 m). The round window is about 3 times wider on
  screen, the holo window about 2.7 times. The glass is clear (it was blue haze), the frame thin, the dot and ring crisp at every size. Zoom on dot and holo:
  42 degrees (was 47 and 46). Flag markers fade while aiming. All 27 guns with every sight: `tools/sights.cjs`.
- **Start in a vehicle.** The deploy strip has a second row: jet, gunship, tank, buggy, boat, with a countdown when one is destroyed. A bot that sits in it
  hands it over and respawns. The jet always starts fresh in the air over the HQ; others are taken over where they are, or brought in fresh at the HQ when enemies
  are within 60 m or the vehicle is badly damaged. "Start in" on the battle screen does the same for the start of a battle (`startIn` in the save).
- **Smoke** fades at floor and ceiling, has a lumpy edge and takes its light from the weather. It used to look like a white box cut off by the ground.
- **Waves**: the generator and its sandbags stand on level ground instead of floating over the fountain. The sandbag ring has no gaps.
- Battle screen: five maps and four modes on one row each.

## After the first play test
- "Shots under a staircase stop at something invisible": bullets asked the collision boxes. Up to 68 % of the shots at a rope bridge or catwalk ended in thin air. Now bullets
  ask the drawn triangles (`src/shots.ts`; a tree per model, 5 to 8 microseconds a shot); bodies keep the boxes. Sight lines ask the boxes first, then the
  triangles. Tree crowns, fences, crates and barrels too. `tools/phantom.cjs all`: 0 of 87 modules stop a shot where nothing is drawn.
- Open wooden stairs have room underneath (kind `o` in kit.json).
- The drone pilot takes up a tablet with the live picture before flying (`src/tablet.ts`, `tools/tablet.cjs`), 1.15 s, and puts it away after.
- Hotel Miramar became too easy (a simulated beginner won 23 of 28), so `foe` went from 0.91 to 1.03: 14 of 28. Others, 14 battles each: island 6, snow 9, canyon 8, volcano 9.
- **Invisible stops on foot.** The rule "steep uphill is slow, cliffs block" read the slope of the ground straight below, also when standing on a bridge or walkway high above it. It stopped players on Volcano Isle's walkways to the middle, on the rope bridges and slowed them on the island bridge. Now only ground under the boots counts, and a low lip (bridge end) is a step, not a cliff. Tests: `tools/walkto.cjs` (every bridge both ways), `tools/walk.cjs` (thousands of short walks per map; what is left is railings, low walls and pipes that can be seen).
- **The constant pling.** The "point captured" tune played every time a bot nearby set down a beacon or raised a shield, about 19 times a minute, and bots' grenades played a menu click. They now make a dull clack where they stand; the tune is for points and battle events only. Birds are rarer, softer, and only on the island and in the canyon, never indoors. Test: `tools/soundcount.cjs`.
- **Enemies vanished up close.** The rule that fades a teammate who stands right in front of the lens also faded enemies: from 4 m, gone under 1.5 m. Enemies are now always drawn in full; teammates turn see-through only under 2.2 m and never vanish. Soldiers could also walk through each other, which put the eye inside an enemy's head; an enemy and the player now keep 0.95 m apart (`keepApart`). Test: `tools/close.cjs`.

# A second indoor map, shots through walls, a slow drone (22 December 2026, asked for by Alfons)

- **Aurora Ferry** (`ferry` in `src/maps.ts`, modules in `tools/blender/ferry.py`): a car ferry at sea, two decks. Below: car deck in sections, crew corridor, mess,
  engine room. Above (3.5 m): cabins, cafe, saloons round an open well, promenade. 10 a side. Median kill distance in bot battles 11.0 m (hotel 14.9 m), 73 kills a minute.
  Simulated beginner: 6 of 10 (`foe` 0.96). Bots went up to 2.6 % stuck at first because of furniture by the car deck; moved, now under 0.3 % in most battles.
  Worst in a fight: 123 draw calls, 380 000 triangles.
- **Hotel Miramar is the start map** at every visit, for old saves too, until the player picks a map by hand (`start` in the save).
- **Shots go through walls** up to 0.55 m thick (`goThrough` in `src/terrain.ts`, `PIERCE` in `src/game.ts`), at most two, for the player and for bots. Damage kept behind a hotel
  wall / ferry wall: rifles about 57 / 67 %, SMGs and pistols 44 / 51 %, shotguns 30 / 36 %, snipers 65 / 79 %. Bots shoot only at what they see. `tools/walls.cjs`.
  The hotel got harder with it, so its `foe` went from 1.03 to 0.96: 6 of 10.
- **Drone**: hold S to creep at 3 m/s (normal indoors 11, full 17). Touching a wall while creeping stops it instead of blowing it up.
- **Waves indoors** never worked: the enemies came in at sea, 125 m out, and stayed there. They now come from the two ends of the building; the boss is an armoured soldier,
  because a walker or tank has no room. The core is only hurt by enemies on its own floor within 6 m.
- Folder 8.9 MB.

## Uppdraget Silo 9, skott genom väggar på alla banor, båten (2026-12-22, Alfons önskemål)

- **Nytt läge Mission** (`src/mission.ts`): spelaren ensam mot vakterna i Silo 9, en lång bunker (`tools/blender/silo.py`) i sju delar: gård, vakthus, celler och kontor, lager, laboratorier, kontrollrum, raketschakt. Målet är datorn bakom raketen: håll F i 5 sekunder.
- Vakterna jagar aldrig. De håller sin plats (högst 5 m bort), hör skott, varnar den som står nära, skjuter kvar mot väggen där spelaren försvann och kastar en granat om spelaren stannar där. Den som är nere kommer inte tillbaka. Vakterna i en del ställs ut först när spelaren når delen före.
- Varje ny del är en återstart och ger full hälsa. Liv: 8, 7, 5 (lätt, normal, svår). Sju lådor med förband och ammunition, en gång var. Bästa tid sparas per svårighet (`mis`).
- Uppmätt med nybörjarspelaren: 9 av 14 på normal, 6 av 6 på lätt, 0 av 4 på svår; 5 till 7 minuter. Högst 53 ritanrop och 275 000 trianglar.
- Uppdraget har en egen bana som inte används i slagen (`solo`, `BATTLE_MAPS`). Slagets bana kommer tillbaka när man väljer ett annat läge (`back` i sparningen).
- **Skott genom väggar** beror på vapen och avstånd till väggen (`PIERCE`, `wallPower` i `src/game.ts`). Pistol: på 3 m går nästan allt igenom, på 80 m inget. Automatkarbin: 47 % av skadan på 3 m, 12 % på 80 m. Prickskyttegevär: 60 % på 3 m, 50 % på 80 m. Test för alla banor: `tools/pierce.cjs`.
- **Aurora Ferry**: skåp, soffor och lastpallar stod i flera dörrar. Flyttade. `tools/gaps.cjs` hittar glipor som ser öppna ut men inte går att gå igenom. Lösa lådor och tunnor inomhus ställs bara där man kommer förbi.
- **Botarnas vägval**: `clearWalk` såg inte tunna väggar mellan två fria platser, så botar kunde gå rakt mot en vägg och fastna. Rättat.
- Små fiender i Waves har vanlig storlek.
- Nybörjarspelaren på normal efter ändringarna: båten 3 av 6, hotellet 4 av 6, ön 9 av 19, snön 4 av 6, kanjonen 3 av 6. Vulkanen hade blivit för svår (3 av 10), så `foe` gick från 1,55 till 1,4: 3 av 7.

## Uppdraget: Recon, natt och larm (2026-12-22, Alfons önskemål)

- **Egen utrustning** (`missionGear` i `src/mission.ts`), oavsett vad som är valt för slagen: Recon med tyst MP5 och tyst M9, omladdning på halva tiden, mer ammunition, 5 granater på E och en ammolåda på X. Ingen drönare, inga raketer och inga belöningar för flera träffar i rad. Sikten och annat från verkstaden följer med.
- **Natt** alltid i Silo 9 (`SOLO_NIGHT` i `src/variants.ts`). De fem närmaste taklamporna lyser på riktigt, N ger mörkerseende.
- **Larm**: en vakt som sett spelaren kallar in 2 till 3 till efter 30 sekunder om han inte stoppas. Han syns genom väggar medan tiden går. Förstärkningen kommer från en dörr spelaren inte ser och går till platsen där spelaren senast sågs. Högst 6 på väg samtidigt, 20 sekunders paus efter ett larm. Lamporna blinkar rött och hornet tutar två gånger.
- En vakt som inget anar ser 24 m i mörkret (45 m när han är vaksam) och tar dubbel skada.
- Nybörjarspelaren: normal 11 av 24, lätt 9 av 10, svår 0 av 14.

## Vakterna: svårare att bli sedd, farligare (2026-12-22, Alfons önskemål)

- En vakt är inte säker direkt. Uppmätt tid tills han ser en stående spelare framför sig ute i mörkret: 0,9 s på 3 m, 1,2 s på 6 m, 2,1 s på 12 m, aldrig på 16 m. Hukad: 1,3 s på 3 m, 2,0 s på 6 m, aldrig på 9 m. Under en lampa syns man längre. En stapel visar hur nära det är, och vakten vänder sig dit.
- En vakt som skadas men överlever larmar efter 15 sekunder i stället för 30.
- Skadan från vakterna är 33 till 54 % högre (0,55, 0,22 och 0,20).
- Nybörjarspelaren, som aldrig smyger: lätt 12 av 12, normal 4 av 24, svår 0 av 12.

## Genomgång mot CrazyGames krav (2026-12-22)

- Provat på den färdiga versionen med en ersättare för deras SDK där annonser är avstängda, som i Basic Launch: ny spelare, alla menyer, uppdraget, resultat. Inga fel, inga anrop till andra servrar, ingen egen fullskärmsknapp, sparningen under 1 kB. 4 MB laddas ner före första matchen, 76 filer, 10 MB totalt.
- Rättat: vapnen sköt 10 % långsammare i 60 Hz än i 144 Hz (nu lika i 30 till 240 Hz). Tangentsymboler är minst 11 px (deras minsta tillåtna textstorlek i 800x450).
- Kvar: nya omslag och filmer (de gamla visar den gamla stilen), prov på riktig dator i Chrome, Edge och Safari.
