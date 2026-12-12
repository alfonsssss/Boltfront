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

# Kvalitetsrunda 2 (2026-12-10)

Före-bilder: shots/r2-before/ (tagg `fore-kvalitetsrunda-2` = utgångsläget, arbetsträdet var redan rent så commit-steget blev en tagg).

## Fas 1 – Alltid hög kvalitet
- Graphics Low/Medium/High borttaget ur meny + paus, auto-sänkningen borttagen, `save.gfx` raderas vid start. `setDetail`, `fx.setQuality` och alla `uLow`-grenar i shaders är borttagna: ingen kod kan längre sänka kvaliteten. lowEnd/touch styr inga grafikfunktioner.
- Alltid: skuggor (PCFSoft 2048), bloom, gräs/dekor, alla effekter, FXAA-pass (SMAA testades men kostade ~100 ms/bild i SwiftShader mot ~15 ms för FXAA).
- Dynamisk upplösning: renderScale 0.6–1.0, steg 0.05, max var 0.5 s, mål 55–66 fps, DPR-tak 1.5.
- Tonmappning + sRGB + gradering i ett och samma pass (OutputPass borttagen) = ett helskärmspass mindre.
- Robotar > 60 m: LOD = en sammanslagen box-mesh per lag/vapen (draw calls 1195 → 509 per bild). Robotar utanför vyn animeras inte.
- Skuggkartan täcker bara ~40 m runt spelaren och uppdateras varannan bild.
- Bloom körs redan i halv upplösning (UnrealBloomPass första mip = w/2). Max 3 dynamiska punktljus (2 mynning + 1 explosion).
- Avvikelse: sammanslagning av statisk geometri görs i Fas 5 när ön byggs om (126 statiska meshar idag, robotarna var de stora bovarna).
- Mätning (tools/fps.cjs, SwiftShader, 28 robotar): före Medium 300 ms/bild, efter full kvalitet 300 ms/bild. (SwiftShader är CPU-rendering; siffrorna är bara relativa.)

## Fas 2 – Ljus, exponering och kamera
- Bloom: threshold 1.05 → 1.6, styrka 0.55 → 0.42, radie 0.5 → 0.35. Robotlister/visir 3x → 1.5x, vapenlister 3.2x → 1.9x, robotarnas rim-glöd nästan borttagen (0.22 i stället för 1.6 + 0.25).
- Explosion: kärnblixt 1.1r → 0.45r och svagare, eldklot mindre/mörkare, chockringen gick från ljus vit platta till dov orange. Ljusa pixlar (>220) på explosionsbilden 2.3 % → 1.3 %.
- Gradering i samma pass som tonmappningen: magenta dras ur mellantonerna, gulddragna högdagrar, blå skuggor, mycket svag kromatisk aberration i kanterna och filmkorn. Ljus: varmare sol (#ffc27a), hemisfär-mark brun i stället för lila.
- Kamera: riktig over-the-shoulder (1.0 m höger, 2.7 m bakom, sikte = tät zoom 1.45 m), kamerakollision mot terräng och hinder via rayHitWorld.
- Lagkamrater nära kameran: dither-fade (screen door) i robotshadern, glöddelar släcks helt medan de tonas, helt dolda under 1.5 m.
- Beslut (användaren, beslutskort): **bara förstaperson** till fots. V-växlingen och axelkameran används inte; fordon behåller jaktkameran. Axelkamerakoden (med kollision) finns kvar men är avstängd.

## Fas 3 – Vapen: design och känsla
- guns.ts omskriven: 7 primärvapen + raketgevär + arc-granat, 30–60 delar var (kylfenor, mynningsbromsar, rails med tänder, ventilationsslitsar, skruvar, kablar, greppskal, magasin/celler). All statisk geometri per vapen = EN PBR-mesh (MeshStandardMaterial; färg + metalness/roughness i vertexattribut, borstad struktur i shadern), lagfärg som accentpaneler, pulserande energiceller. Miljöljus: liten PMREM av solnedgångshimmel (gfx.buildEnv).
- Rörliga delar (animateGun): Pulse Rifle-spole laddas med värme, Trident tre burst-lysdioder, Heavy Repeater roterande sexpipigt kluster kopplat till spinT, Scatter-pump som rör sig vid skott, Volt Marksman linsreflex, Rail Lance blå båge mellan skenorna + ånga efter skott, magasin/cell ut och in vid omladdning, raketgeväret visar raketen.
- Tredjeperson: vapnen 1.15 → 1.45 i skala. Förstaperson: viewmodel med sway, gång/sprint-gungning, sprintpose, omladdningsrörelse, rekyl i modellen.
- Rekylmönster: vertikal klättring + sidodrift (sinus över salvan) + brus; återhämtning långsam medan avtryckaren hålls, snabb när man släpper. Skada/eldhastighet/magasin/räckvidd orörda (tools/weapons.cjs samma resultat).
- Hylsor/celler/hagelpatroner: poolade InstancedMesh med studs och toning (fx.shell), även från botar inom 30 m.
- Hårkorset visar faktisk spridning (game.spreadNow() i pixlar vid aktuell FOV). Träffljud + eget headshot-ljud, flytande skadesiffror (kan stängas av i inställningar), "+100 KILL"-popup.
- Loadout: varje kort visar en live-renderad roterande 3D-modell (preview.ts, en liten egen renderer) och staplar för skada, eldhastighet, räckvidd och kontroll.
- Avvikelse: "kill = delar flyger isär med fysik" fanns redan (fx.breakApart); robotens nya delar kommer i Fas 4.

## Fas 4 – Robotar som stridsmaskiner
- robot.ts omskriven. Ledstrukturen (body/torso/head/arm/leg/knee-grupper och deras positioner) och hitbox-sfärerna i game.ts är exakt som förut.
- Ny design: lagerpansar på bröst, axelplåtar i lager, sensorhuvud med visir och kindplåtar, ryggpaket med ventiler, avgasrör och antenn, hydrauliska kolvar på lår, smalben och överarmar, knäskydd, tunga fötter med tå- och hälplåt, panellinjer.
- Material: neutral bas (Tide = benvit + stål, Ember = mörk gunmetal), lagfärgen bara som ränder, axelplåtar, kam och emblem. PBR (MeshStandard) med slitage i shadern: repor, flagnad färg och smuts/damm nedtill på benen. Glöd ligger i ett vertexattribut och släcks av dither-fade.
- Varje kroppsdel är EN sammanslagen mesh: ~10 draw calls per robot i stället för 39.
- Klasser från vapnet: lätt (SMG/Carbine: smal, lång antenn + sensorfena), medel (Rifle/Marksman), tung (Repeater/Scatter/Rail: breda axelplåtar, kylpuckel på ryggen, pannpansar, grövre ben). Bara visuellt.
- Animation: gång med tyngd (höften sjunker vid varje steg, tyngre klass = mer), fötterna följer marken (terränghöjd under varje fot böjer knä/ben), andning i vila, rekyl, stagger när de träffas, omladdnings- och sprintpose.
- Skadetillstånd: under 50 % HP lossnar bröstplåt + axelplåt (flyger iväg som debris), gnistor och rök. Vid död faller roboten isär i sina delar som ligger kvar ~10 s.
- Spelarens robot: guldaccent på axelplåtar/kam/emblem, extra antenn och mantel.
- LOD (> 60 m) byggs nu från samma delar som rena lådor utan småsaker.
- tools/robots.cjs tar uppställning nära, på 30 m och skadad.

## Fas 5 – Ön och världen
- Terräng: 300×300 segment (4× fler trianglar än förut, ~1.1 m mellan hörn överallt, alltså även vid punkterna), mjuk skuggning i stället för platta trianglar, mjukare kullar (4 oktaver, mjukade mesa-kanter).
- Terrängshader: sand med vindrippel vid kusten, torr jord med sprickor (voronoi, bara i oregelbundna fläckar och inom 70 m så det aldrig ser ut som kakel), oliv/gul gräsmark, grå sten med skikt i branta sluttningar, mikrodetalj. Ingen rosa ton. Skummet vid stranden rör sig.
- Vegetation: ~6000 böjda grästuvor med vind (tunnas ut efter 55–72 m), 3 busktyper, 4 trädtyper + torra palmer vid stranden. Gamla glesa spikar och färgade skrotprickar borttagna. All dekor delad i 85 m-rutor så kamera och skuggkamera kan sålla bort hela rutor.
- Däckspår: mjuka spårmärken läggs där fordon faktiskt kör (var 0.8 m per sida) och tonas bort på 25 s (900 i pool).
- Temapunkter (src/world.ts): A radarstation med roterande parabol, B hamn (kaj, containrar, kran med krok), C borg med fyra torn och flaggor, D kraschat landstigningsfartyg som ryker, E raffinaderi med tankar och fackla. Skyddsmurarna har punktens stil (betongbarriär, containrar, stenmur, skrovplåt, rörställ) men exakt samma kollisionsyta som förut. Landmärkenas hinder är punktsymmetriska så inget lag får bättre skydd. Nav-fältet byggs efter världen, så botarna går runt allt.
- Förstörbart (poolat, speglat): lådor, oljefat (exploderar och kan kedja), staket och glasrutor. Går sönder av skott, explosioner och fordon; kommer tillbaka efter 45 s när spelaren inte står nära.
- Liv: fågelflockar, två dammvirvlar, rökpelare från strider vid horisonten, fyr med svepande ljuskägla, vågor.
- Kartvarianter (src/variants.ts), slumpas varje strid, ?map=sunset|fog|storm för test: **Sunset** (varm guldsol, blå skuggor), **Morning Mist** (blek sol, tät dimma 6–150 m, svalare färger), **Storm Night** (mörkt, regn runt kameran, blixtar med åska, våt mörk mark). Bara ljus/himmel/väder ändras; karta och balans är desamma.
- Mätningar: sim 300 s → 217 kills (före 207), liknande biljettkurva; weapons.cjs oförändrat. Rendering i SwiftShader (CPU, 0.6 upplösning, mätt med tools-profil): 234 ms före fas 5 → ~310 ms efter. Ökningen är främst terrängens pixelshader och skuggpasset; på en riktig GPU är detta litet, och dynamisk upplösning fångar resten. Avvikelse noterad.
- Verktyg: tools/points.cjs (en bild per punkt + mark), tools/variants.cjs (samma vyer i alla tre varianter).

## Fas 6 – Effekter och fordon
- Explosioner: brusförskjuten eldboll (shader, gul → orange → mörkröd → sot, aldrig vit), utkastade eldtungor, svart rökpelare som fortsätter stiga, dammkjol + chockring längs marken, studsande skräpbitar som drar rök, mjuk sotfläck med ojämn kant, ljus och skakning. Mätt: 0.2 % nästan vita pixlar vid 12 m (krav ≤ 15 %).
- Tunnare spårljus (ca 45 % smalare). Kulhål i marken: pool på 200 som tonas bort efter ~20 s. Damm från fötter (bara nära kameran), hårda landningar och fordon.
- Stridsvagn: 6 bärhjul + drivhjul/spännhjul per sida, rullande band, pansarkjolar, två svajande antenner, vagnchef i luckan, eldrörsrekyl och rykande eldrör efter skott. Buggy: individuell fjädring per hjul med synliga armar/fjädrar, antenn, synlig förare i sätet. Fordonen har nu PBR-material (metall/råhet).
- Skadelägen: rök under 50 %, eld från motordäcket under 25 %, explosion med två eldbollar → brinnande vrak (eld ~9 s, sedan rök) tills fordonet återuppstår.
- Verktyg: tools/fxshots.cjs (explosionssekvens 12 m, stridsvagn hel/brinnande/vrak, buggy).

## Fas 7 – Spelkänsla och spelflöde
- Balans: vapenvärden och matchlängd orörda. Sim före: 300 s → 207 kills; efter fas 7: 300 s → 213 kills, biljetter 93/102 (liknande kurva, jämn match).
- Rörelse (spelaren): **glid** (spring + C, även vänster Ctrl) med sänkt kamera och lätt lutning, går att skjuta under glidet; **klättra över** (Space framför en låg mur/sten 0.5–2.4 m hög, landar på andra sidan); **thruster-dash** (dubbeltryck Shift, 1 laddning, 4 s nedkylning, mätare ovanför ammo). Avvikelse: Ctrl+W stänger fliken i webbläsare och kan inte blockeras, så C är den tangent som visas i hjälpen.
- Bot-AI: söker skydd bakom murar/stenar mellan sig och målet och lutar ut för att skjuta (gömmer sig och laddar om däremellan), en del av en grupp på väg mot samma punkt flankerar i en båge, kastar granat mot klungor (≥2 fiender inom 5 m, 1 per liv, påfylls vid förrådslåda), vänder sig mot den som skjuter på dem. Träffsäkerhet per svårighetsgrad fanns redan (DIFF) och är kvar.
- Killstreak-banderoller (3/5/8/12/16/20), XP-popups: +100 KILL, +50 HEADSHOT, +150 CAPTURE, +50 ASSIST. Strids-XP = summan av popuparna + 1500 vid seger / 500 vid förlust; rangtrösklar ×10 och sparad XP migreras ×10 en gång, så ingen tappar rang. "PROMOTED"-banderoll mitt i striden när man går upp i rang.
- Killcam: 3 s långsam bana runt den som dödade dig, med namn, vapen och kvarvarande pansar. Sedan dödsskärm med **karta** där man klickar på egen punkt eller HQ (fiendepunkter visas men går inte att välja).
- Last stand när ett lag har < 30 biljetter: stor banderoll, himlen/disen glider mot rött under ~7 s, radiomeddelande. (Musiken kopplas i fas 8.)
- Lagradio: korta textmeddelanden från lagkamrater (punkt tagen/förlorad/anfallen, last stand), max 4, tonas ut.
- Förrådslåda vid varje punkt (lampa i ägarlagets färg): spelaren får full gadget, +50 pansar och fullt magasin (12 s nedkylning); botar fyller raketer/granat.
- Verktyg: tools/p7.cjs (glid, dash, klättring, banderoll+radio, killcam, kartval, last stand).

## Fas 8 – Ljud
- Ny ljudmotor (src/audio.ts), helt procedurell (0 byte ljudfiler, så inget av 2 MB-utrymmet används). Bussar: effekter, musik, ambience → kompressor. Gemensam reverb (genererat impulssvar 2.4 s).
- Varje ljud panoreras från lyssnaren (kamerans position och riktning), dämpas med avstånd, får lågpass som stängs med avstånd (nära = skarpt, långt = dovt) och kommer fram senare enligt ljudets hastighet (max 0.35 s). Långt bort = mer eko.
- Vapen i lager: överljudssmäll + kropp/tryck + vapnets egen klang + mekaniskt klick (bara nära) + eko-svans. Egen profil för alla 7 vapen + fordons-MG.
- Explosioner: sub-bas-svep, sprakande kropp, skräp som skallrar, stor reverb, och de duckar musik/ambience en kort stund.
- Metalliska fotsteg (tyngre för LMG/Scatter-robotar, lättare för SMG/Rail), landningsduns, glid-, dash- och klätterljud, kulvissling när fiendeskott passerar nära huvudet (panorerat åt rätt sida).
- Ambience: vind som andas, bränningar nära stranden, regn i Storm Night, avlägsna strider (dova smällar/salvor), fåglar på lugna kartor, åska efter blixtar.
- Dynamisk musik (procedurell loop Am–F–C–G): lugn pad i menyn → bas, trummor och arpeggio läggs på när striden runt spelaren hettar till (skott, träffar, explosioner nära) → full intensitet och högre tempo vid last stand. Seger/förlust-stinger. Ny inställning: Music On/Off (Sound-knappen styr allt).
- Test: alla röster körda utan fel; mixen ger signal (tools: window.__audioLevel).

## Fas 9 – HUD, meny och segerskärm
- HUD: kompass högst upp (grader + punktmarkörer med avstånd), segmenterad pansarmätare (10 celler + siffra), ammo med vapenikon och reservammo (magasin × 5, påfylls vid förrådslåda; omladdning tar från reserven), fångstring runt siktet i stället för den gamla rutan, radio, killcam-kort, dash-mätare.
- Reservammo är ny regel (inte bara visuell): 5 extra magasin per liv + förrådslådor. Botar påverkas inte.
- Startskärm som "garage": spelarens robot på en snurrande plattform med valt vapen, rang och XP under, vapen/gadget/inställningar till höger. HUD:en göms när menyn är öppen.
- Segerskärm: MVP-kort med robotmodell, statistik (kills, deaths, captures, träffsäkerhet), XP-uppdelning rad för rad, rangmätare, konfetti.
- Läsbarhet 800×450: alla texter har en minsta storlek (max()-golv). På 800×450 scrollar högerkolumnen i menyn; Deploy-knappen syns alltid.
- Verktyg: tools/menu.cjs (meny, HUD, segerskärm i 1280×720 och 800×450).

## Slutkontroll (runda 2)
- Skärmdumpar: shots/r2-after (7 jämförelsevyer + robots/, points/, variants/, fx/, flow/ med killcam och spawnkarta, guns/ med närbilder och siktesbilder). Före/efter sida vid sida: shots/r2-compare (tools/compare.cjs).
- Jämförelsevyerna tas nu i Sunset-varianten (?map=sunset) så att de liknar det gamla ljuset; fordonsbilden återställer fordonet till basen först, och punktbilden flyttades 3.5 m eftersom en glasbarrikad nu står på den gamla platsen.
- Justerat efter granskning: Sunset fick mer fyll-/himmelsljus (stenar i motljus var nästan svarta), MVP-kortet visar hela roboten, HUD:en göms bakom startmenyn.
- Bygge: inga fel. Inga sidfel i något testskript (enda konsolfelet är CrazyGames SDK-skriptet som inte kan laddas i testmiljön).
- Vapen: tools/weapons.cjs ger samma värden som före rundan. Sim 300 s: 192 kills, biljetter 94/98 (före: ~207 kills, liknande kurva).
- Storlek: dist 0.8 MB, zip 0.26 MB (gräns 8 MB). Inget ljud- eller bildfiler, allt procedurellt.
- CrazyGames: ingen egen helskärmsknapp, ingen Escape, inga externa länkar, all fysik med delta-tid, text läsbar i 800×450.
- Kvarstående avvikelse: renderingen är tyngre än före runda 2 (mest terräng och skuggor); dynamisk upplösning (0.6–1.0) tar hand om det på svagare datorer.

## Efter runda 2 (2026-12-12): mindre dimma + väderval
- Användaren: för mycket dimma. Dimavstånd nu Sunset 160–520 m (förut 120–430), Mist 45–340 m (förut 6–150), Storm 90–420 m (förut 50–300).
- Nytt val "Weather" i startmenyn: Random / Sunset / Mist / Storm, sparas (save.weather). Byter ljuset bakom menyn direkt. ?map= i adressen vinner fortfarande (för tester).
