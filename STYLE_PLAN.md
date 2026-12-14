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

## Fas 2 – soldater (klar)
- `src/soldier.ts` ersätter robotarna; `robot.ts` re-exporterar bara (`export * from './soldier'`), så game/kits/streaks/preview/fpv/waves är oförändrade i logik.
- **Beslut: en SkinnedMesh per soldat** (kropp + kit sammanslagna, vertexfärger, 11 ben: body, torso, head, armL/elbowL, armR/elbowR, legL/kneeL, legR/kneeR) + 1 skinnad outline + halsduk (2 små plan i torso) + vapnet → 4–5 draw calls per soldat (budget 6).
- Samma led-positioner som robotriggen, så huvud (1.84–1.95) och torso (1.3) ligger på de oförändrade hitboxarna.
- Klass syns i silhuetten (geometri per klass): rifleman, assault (jetpack bara för spelaren, låga i munstyckena), engineer (gul bygghjälm med lampa, verktygsbälte, svetsglasögon), recon (huva, kikare, lång antenn), heavy (×1.14 bredare, visir, axelskydd), medic (vit hjälm med GRÖNT plus, väska), pilot (pilotmössa med öronlappar, flygjacka med pälskrage).
- Lag: Tide = teal jacka, vit hjälm med teal rand, navy byxor, guld; Ember = orange jacka, grafit hjälm med orange rand, brunt, gul. Spelaren: guldmärke + röd/kräm halsduk. Hudton slumpas (4 nyanser), glasögon uppfällda på 40 %. Tide ler, Ember har bestämda ögonbryn.
- Skins = kläder (kamouflage via uPat på jacka/byxor, guld/krom-detaljer, halsdukar).
- Animation: löpning med studs och squash & stretch, sprint-lutning, andning/titta runt/viktskifte i vila, vänster vante på handskyddet via 2-bens-IK (tonas ut vid sprint/omladdning/kast), omladdning, kast, luft/jetpack/glid-poser, träffreaktion åt rätt håll (`setHitFrom`), haltar under 50 % hp.
- Skada < 50 %: sot/lera i shadern (`uDirt`) – inget lossnar (`setRobotDamaged` returnerar []).
- Död (PEGI 12): välter (0.55 s), hjälmen flyger av och studsar, efter 1.5 s tecknad rökpuff med stjärnor (`fx.poof`), borta vid 1.62 s. `breakApart` används inte längre för soldater (finns kvar för fordon/mech).
- Träffar på soldat: tygtuss + damm (`fx.tuft`), inga gnistor.
- LOD > 60 m: en sammanslagen lågpoly-figur utan outline, samma material. Ingen animation utanför vyn (som förut).
- Första person: vantar + ärmar i lagfärg med krämmudd och tunn outline.
- Texter: "robot" → "soldier" i meny, inställningar, dagliga uppdrag, bootskärm; robotnamn → callsigns (Moose, Pepper, Ziggy, Biscuit …).
- `thermalU` flyttad till style3d.ts (bröt en importcykel).
- Tester: tools/soldiers.cjs (närbilder per lag/klass, löpning, skadad, 30 m, första person), tools/death.cjs (död → puff → borta → respawn återställer). fixes6, p2 (förmågor, minor, sköld, x-ray) och weapons OK efter bytet.

## Fas 3 – vapen (klar)
- Samma modeller och mått i längdled (mynning, sikte, mount-punkter, anim-delar orörda) men leksakstolkning i guns.ts:
  alla delar 1.4× bredare, rör/pipor/knoppar 1.45× tjockare, lådor med stora mjuka hörn (RoundedBox r ≥ 32 % av minsta mått).
- Färre men tydligare delar: skruvar, ventilationsspår och tunna kablar borttagna (kablar blev tjocka slangar).
- Palett: skifferblå kropp, krämfärgade pipor, guldband (rings), lagfärgade paneler; rim-ljus + bred mjuk glans på blanka delar och svart outline (0.022 i världen, 0.011 i första person).
- Siktena ligger kvar på samma höjd: tools/sights.cjs (rifle/lmg/rail, 18 bilder) utan fel, punkten mitt i siktet.
- Före/efter: shots/style-before/guns och shots/style-after/guns (tools/guncloseup.cjs, nu med MAP=sunset för rättvis jämförelse).

## Fas 4 – värld (klar)
- Terräng: toon-rampen + varmare palett (solvarm sand, varm jord, mjukt mättat gräs, lila-grå sten), inga sprickmönster, mjukare skiktning, stora mjuka ljus/mörk-fläckar + fint korn nära kameran. Mer gräsmark.
- Stenblock: rundade "klumpiga bollar" (icosa nivå 3, samma ~1 m radie som förut så hinder/skott stämmer), ljus solblekt ovansida, mörkare fot, rim-ljus, outline. Ritas nu som 2 instanced draws (+2 outline) i stället för 140 meshar.
- Träd: Avalanche-granar (staplade, lätt vridna koner, mörk/ljus växelvis, ljusa toppar), runda lövträd och buskar som klot-kluster, cypresser som staplade klot, varmare palmer och blommor. Samma storlekar → träffvolymerna (VOL) är oförändrade. Alla med vindgung + instanced outline som gungar med (ny `addOutline(im, w, sway, far)`).
- Byggnader (buildings.ts): krämputs-block med mjuka hörn, stensockel, träramar med varmt upplysta fönster, fönsterbräda, terrakotta-tak; rim-material + outline. Rasering/fysik orörd.
- Landmärken/skydd (world.ts): alla lådor rundade (rbox), rim-material + outline; lådor/tunnor i varmare färger (röd tunna med krämband, gul skylt).
- Flaggstänger/baser: rim-material + outline.
- Himmel: mjuka runda moln (cumulus) med ljusa ovansidor; gradient, soldisk, fåglar och stjärnor fanns redan.
- Vatten: mjukare turkos, stiliserade vita våglinjer mot stranden + skumkant.
- Storm: exponering 1.32 (1.5 blev för ljust med den nya paletten).

## Fas 5 – effekter (klar)
- Explosion: kluster av 4–6 klumpiga eldbollar (toon-band gul kärna → orange → röd kant) som poppar upp snabbt, svalnar till runda grå ovanbelysta rökpuffar, stiger och krymper. Kort ljusblixt (fanns), runda flamklickar, ljusa rökpuffar i stället för svart pelare, ljus dammring på marken, studsande rundade bitar (rim-material).
- Inga metallflagor från explosioner; färre gnistor. Vrak- och fjärrök är mjukt grå i stället för svart.
- Träffar: damm på mark, gnistor på metall/fordon, tygtussar på soldater (från fas 2).
- Spårljus: kortare (max 3.2 m), mjuka rundade ändar, lagfärg något mindre neon.
- Alla partiklar är mjuka (smoothstep-skivor, fanns redan).
- Bilder: shots/style-before/fx och shots/style-after/fx (tools/fxshots.cjs), ingen vitklippning (0 % vita pixlar).

## Fas 6 – fordon, heli, mech (klar)
- vehicles.ts: alla delar rim-material (toon-ramp + kantljus), rundade hörn (RoundedBox 2 segment, radie ≥ 30 % av minsta mått), outline på alla delar ≥ 0.7 m.
- Färger: kroppen i lagfärg (teal / orange), krämfärgade paneler, guld/gula detaljer, marinblå mörka delar.
- Buggy: stora mjuka däck (torus) med krämnav och guldbult som visar snurret. Stridsvagn: krämfärgade bandhjul, guld-drivhjul, tjockare pipa med guldmynningsbroms, mjuka band (toon-ramp).
- Förare/pilot: en sittande soldat (samma soldatmodell, lagfärg) i stället för robotfiguren – syns i buggyn, i tankens lucka, i helikopterns glasbubbla och i mechens cockpit.
- Helikopter: glasbubbla över cockpit, nosen sänkt så piloten syns. Mech: rundad stridsdräkt med glaskupol + guldring framtill och soldaten synlig inuti.
- Vrak: mjukt mörklila rim-material i stället för svart; outlines byts inte ut (namnet 'outline' hoppas över).
- Drönare (streaks/fpv), jetplan, Waves-fortet och förrådslådor använder rim-material.
- Bilder: shots/style-before/vehicles, shots/style-after/vehicles (+ heli-front.png, mech-front.png från tools/cockpits.cjs).

## Fas 7 – UI
- Typsnitt: Barlow Condensed 800/900 (rubriker, siffror, HUD) + Barlow 700, samma som Avalanche (@fontsource, inget CDN). Chakra Petch borttaget.
- Palett från Avalanches "Slope signs": ink #1c2340, snow #f8fbff, frost #e3ecf8, sky #3fb0f5, go #4fd08a, gold #ffc534, orange2 #ff9a3c. Kant .16–.22rem ink + hård skugga nedåt, inga glöd/gradienter.
- HUD: biljetter och punkter i vita piller, klocka/front som små piller, killfeed som små vita kort, toast/banners som skyltar med färgad kant, armor + ammo som vita kort, radio/squad/killcam/hint i samma kort.
- Klassförmåga och killstreak = stora runda hörnknappar (blå resp. guld, orange när klar) med laddningsring (SVG, pathLength 100) och tangentbricka under, som Flip/Rocket i Avalanche. Gamla mätaren dold.
- Hitmarker/träffsiffror: vita/guld med navy kant.
- Menyer: vit tavla med navy kant, h2 som navy rubrikband med orange underkant, orange deploy-knapp, vita kort med guldmarkering för valda. Garaget visar den nya 3D-soldaten (preview.ts oförändrad, men MVP-kameran lite längre bak så hela soldaten syns). Spawnkarta, Waves-butik, segerskärm (titel som skylt i lagfärg) och bootskärm (himmel + snö, logga på skylt) omgjorda.
- 800×450: garagets soldat får fast höjd 11em när höjden < 520 px så den inte krymper till en prick.
- tools/p4.cjs: wave-rensningen dödar nu 3 gånger (en robot mitt i spawn kunde stå kvar, slump i testet, inte spelet).

## Verifiering (pågår)
- Skadevärden: inga ändringar i vapen-/skadekod (git diff 643beca..HEAD), tools/weapons.cjs ger samma utdata före/efter.
- Matchlängd tools/sim.cjs: före 360 s, efter 330 s (en körning var, inom slumpen).
- Prestanda: första mätningen i stor strid (30 mot 30) var tyngre än före (3,4 M trianglar mot 1,1 M). Åtgärder: soldat 15,4k → 7,3k trianglar (färre segment, rundade lådor med 1 fas), vapen i händerna 6k → 2,7k (LOWG), soldaternas konturer släcks bortom 28 m (då är de under en pixel), träd-bollar < 0,7 m och stenar en detaljnivå lägre. Direkt renderingstid i SwiftShader nu ~450 ms mot ~410 ms före; i hela bildrutan fortfarande ~30 % tyngre i mjukvarurenderaren. Riktig GPU ej mätt här.
- Jämförelsebilder: shots/style-compare/ (16 st, FÖRE vänster, EFTER höger).

## Efter användartest (2026-12-14 kväll)
- Konturer på vapen tunnare: i världen 0.022 → 0.013, första person 0.011 → 0.0045, FP-armar 0.008 → 0.005.
- Siktning (tools/aimall.cjs, alla 21 vapen + raket/granat, höft + sikte): raketgeväret siktas nu från axeln bredvid röret (siktetyp 'launcher') med ett eget ringsikte med fallmarkeringar; granaten får en kastmarkering. Siktande vapen sitter ~7 cm längre från ögat så de tjocka leksaksvapnen inte täcker halva skärmen.
- Laddning: vapenkorten i menyn ritades om varje bildruta (20+ renderingar + kopiering); nu ritas bara valt kort varje bildruta, övriga en gång (max 3 nya per bildruta). Menyförhandsvisningarna startar först när laddningsskärmen är borta. Menyn byggs före shader-förkompileringen.
- Ljud: hårdare röstbudget (max 56 samtidiga, långt bort först), röster räknas 0,9 s i stället för 0,5 s, och varje röst kopplas loss 4,5 s efter start så avslutade noder inte ligger kvar på ljudtråden.

## Fas 7 – verkligare vapen (Blender) och ljud (Pedalboard)
- Vapnen byggs i Blender: `tools/blender/guns.py` (bpy) → `npm run models` → `public/models/guns.glb` (meshopt, laddas i boot av `loadGunModels`).
  Profil-extruderingar med fasade kanter + booleska urtag: utkastarport, slidräfflor, M-LOK-spår, picatinnyskenor med tvärspår,
  riktiga pistolgrepp (bakåtlutade, fingerspår), varbygelsöglor, avtryckare, mynningsbromsar/flamdämpare med hål, pipor med lopp.
  Kurvade magasin (AK, MP5, STANAG), pumpstock med räfflor, fluted revolvertrumma. Bakad ambient occlusion per hörn (Cycles) i skrevor.
- Samma palett, team-accent, rim-ljus och kontur (materialnamnen i Blender = palettnycklarna). Mynning, sikte, mount-punkter och
  glow-delar ligger kvar i guns.ts; sikten kontrollerade med tools/sights.cjs. Låg-LOD (`_lo`) för vapen i soldaternas händer.
  Utan filen används de gamla kodmodellerna. Kontaktark: `tools/gunsheet.cjs` (`Q=code=1` för de gamla).
- Ljud: `tools/audio/sfx.py` renderar 81 ljud med Spotify Pedalboard (saturation, kompressor, EQ, reverb, limiter) till en
  ljudsprite `public/audio/sfx.mp3` + `src/sfxmap.ts`. Skott i lager (överljudssmäll, mynningstryck, kropp, mekanism, mark-
  och terrängreflexer, utomhussvans), 2–3 varianter per vapen, separata fjärrskott som tonas in med avståndet, explosioner med
  skräp som regnar ned, magasin ur/i, mantel/slutstycke, pump, hylsor som studsar, fotsteg på grus, kulvisslingar, rikoschetter.
  Spelas genom samma röstkedja (avståndsfilter, panorering, ljudhastighet, reverb); UI, musik och ambiens är kvar procedurella.
