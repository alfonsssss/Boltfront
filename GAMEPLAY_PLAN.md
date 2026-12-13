# Gameplay-runda (2026-12-12)

Mål: mer kaos, snabbare tempo, tydliga mål och wow-ögonblick (Ravenfield-känsla). Beslut och avvikelser per fas.

## Fas 1 – Snabbare tempo
- **Spawnskärm** (efter killcam): karta med HQ, egna flaggor som inte är omstridda och levande squad-kamrater. En kamrat är gråad med orsak (IN COMBAT / IN VEHICLE) om den tagit skada de senaste 4 s eller har en fiende inom 15 m. Spawn vid kamrat = 2–3 m bakom, samma riktning. Förvalt alternativ (guldring) = det som ligger närmast fronten; squad-kamrater föredras lite. Knappen **QUICK SPAWN** (mellanslag) väljer det direkt och spawnar så fort timern tillåter. Knapparna uppdateras 3 ggr/s medan man väntar.
- **Respawn**: spelaren 3 s, botar 3–5 s (halveras i Final Battle).
- **Bot-spawn**: squad-botar vid spelaren om hen är säker. Övriga botar spawnar hos en gruppkamrat (eller annan lagkamrat, 80 %) som står vid en front och inte träffats på 1,5 s utan fiende inom 10 m; annars 70 % vid egen flagga närmast fronten, resten vid basen. *Avvikelse:* specen sa bara flagga/bas, men flaggorna ligger ~90 m från varandra så botarna gick för länge; med kamrat-spawn klarar fronttestet 60 %.
- **Fordon**: ett fordon som står vid basen får en bot inom ~1–3 s (närmaste lediga bot inom 70 m, annars spawnar en väntande bot bredvid).
- **Fronter** (computeFronts, varannan sekund): primärfronten är gemensam för båda lagen = omstridd punkt, annars punkten mitt emellan lagens territorier (lika långt via nav-rutten från båda lagens flaggor/bas). Den ligger kvar tills ett lag hållit den ostört i 45 s (så det hinner bli motanfall) och nästa front väljs nära den förra. Sekundärfronten är lagets egen bästa anfallspunkt (närmaste flagga laget inte har). Försvar = egen punkt med fiender på. *Avvikelse:* när båda lagen räknade sina egna fronter gick de förbi varandra; med gemensam primärfront möts de.
- Botar: ~65 % primär, ~25 % sekundär, ~10 % försvar. Grupper om 3–6 med en ledare; följare håller ihop med ledaren på vägen, ledaren saktar in för eftersläntrare. Botar i strid långt från fronten fortsätter trycka mot den i stället för att stå still på fältet.
- HUD: matchklocka (nedräkning till tidsgränsen) + "FRONT: C + B" under kompassen, pulserande ring på fronten i minikartan, kompassen och spawnkartan.
- **Kortare matcher**: standard 16 robotar/lag, **230 tickets** (inte 120: fronterna ger ungefär dubbelt så många kills per minut, och med 120 tog matcherna ~2 min). Bleed: 1 punkts underläge = 0,06 tickets/s, 2+ = 0,08/s per punkt, dubbelt i Final Battle.
- **Final Battle** vid 4:00 eller när ett lag har < 25 tickets: alla botar till punkt C (eller den omstridda punkt som ligger närmast mitten), dubbel bleed, halverad respawn, musiken på max, röd himmel, banner. Tidsgräns 6:00 (Lång: 9:00 / 12:00), då vinner laget med flest tickets.
- Inställningar: Match length Short (standard) / Long. Tickets 150/230/350. Robotar 8/16/22/30. Gamla sparfiler flyttas till de nya standardvärdena en gång.
- **Resultat**: tools/matches.cjs, 6 matcher: snitt 5:12 (4:11–6:00), jämnt (3–3 i vinster). tools/p1.cjs: 65–70 % av botarna inom 40 m från fronterna (snitt 50–70 s), spawn vid squad-kamrat och flagga fungerar, Final Battle startar.

## Fas 2 – Klasser och upplåsningar (klar)
- `src/kits.ts`: fyra klasser. Assault jetpack (vy 15 + 0,75 s dragkraft ≈ 8 m upp, ~10 m framåt, 8 s), Engineer (håll F = reparera 25 hp/s med svetsgnistor, X = mina, max 3, 10 s, lampa i lagfärg), Recon (drönare cirklar siktpunkten 8 s, markerar fiender inom 35 m i hela laget: röd siluett genom väggar + minikarta, 20 s), Heavy (sköld 5 s / 400 skada, stoppar kulor framifrån men inte explosioner, spricker visuellt, 15 s; 125 HP, 10 % långsammare).
- Tangent X (touch: egen knapp) + mätare nere till höger. F: kort tryck = fordon, håll = reparera.
- Botar: klasser fördelas jämnt (id % 4) och använder förmågor via en gemensam "think" var 0,25 s (Assault hoppar mot omstridd punkt, Recon skickar drönare mot mål/front, Heavy skölden när den blir beskjuten, Engineer lägger minor på väg mot fronten och svetsar skadade fordon inom 40 m).
- `src/progress.ts`: 30 ranker. rankXp(i) = (767i + 433i²) avrundat till 50 → rank 2 = 1 200 XP (en match), rank 5 ≈ 10 000 XP (~5 matcher). Upplåsningar enligt schemat; övriga ranker ger skins (21 st, Solid Gold på rank 30).
- Beslut: befintliga spelare behåller vapnen de hade valt (save.owned = [prim, gad] vid migrering). XP-värden behölls (gamla sparfiler får alltså direkt sina ranker i nya skalan).
- Låsta kort visar hänglås + "Rank X", går inte att välja (skakar + nekarljud). Garage-flik SKINS med färgprover; garage-roboten är 3D-förhandsvisningen. "Nästa upplåsning" i huvudmenyn och på segerskärmen, upplåsningar listas i PROMOTED-bannern och på segerskärmen.
- Test: `node tools/p2.cjs` (lås, spara/ladda, migrering, varje förmåga för spelare, bot-användning per klass och botsvetsning). Alla OK.

## Fas 3 – Killstreaks och Mech (klar)
- `src/streaks.ts` (en modul, poolade objekt). Belöningar sparas i en kö och kallas in med Z (touch: stjärnknapp som bara syns när något finns). HUD visar 3/5/7/10-stegen, "X kills to …" och vilken belöning som väntar.
- 3 kills SPY DRONE: alla fiender (även fordon) på minikartan i 15 s; botar i laget ser dem också (ingen ryggvänd-spärr).
- 5 kills ATTACK DRONE: cirklar ägaren på 13 m höjd i 25 s, skjuter närmaste synliga fiende inom 40 m. 220 HP; spelare kan skjuta ner den (strålen träffar drönaren), botar i närheten skjuter tillbaka. Faller i spinn och exploderar.
- 7 kills AIRSTRIKE: Z öppnar en karta (spelet fortsätter, ingen paus) där man klickar målet; Avbryt behåller belöningen. 2 s varning med siren och pulserande röda markeringar, sedan flyger ett jetplan (kastar skugga + mörk "blob" på marken) från eget basområde över målet och 6 bomber (radie 10, 220 skada) slår ned i en linje med 7 m mellanrum.
- 10 kills TITAN MECH: nytt fordonsslag 'mech' i vehicles.ts (återanvänder fordonssystemet: skada, kamera, vrak, botförare). Landar med raketmotorer, landningen skadar fiender, piloten kliver in. 45 s, 1500 HP (kulor gör 12 %), autokanon (vänsterklick), 6-raketssalva (X, 6 s), stamp (Space, 4 s, 7,5 m). Fotsteg skakar kameran och lämnar fotspår. Självförstörs med stor explosion när tiden är slut; vraket försvinner efter 14 s. Botar prioriterar mechen (avstånd ×0,4 i målval).
- Botar: varje bot räknar sin egen streak; laget får kalla in högst en belöning per minut (flyganfall siktar på största fiendeklungan, aldrig nära egna). Killfeed visar "namn ★ BELÖNING"; motståndarens belöningar ger en röd WARNING-banner.
- Beslut: mech-kills räknas inte mot nya streaks (annars kedjar mechen). W-tangenten ensam är framåt (KeyZ var en gammal AZERTY-reserv, Z är nu streak-tangenten; tangentkoder är fysiska så AZERTY fungerar ändå).
- Test: `?streak=10` ger alla belöningar. `node tools/p3.cjs` testar varje belöning för spelaren och botar, kartväljaren, mechens vapen/livstid, och update()-kostnad 30 mot 30 med flyganfall+mech+drönare (0,97 → 1,08 ms per bildruta). Alla OK.

## Fas 4 – Spellägen (klar)
- Lägesval överst i garaget (CONQUEST / FRONTLINE / WAVES), sparas i save.opts.mode. Byte bygger om striden bakom menyn.
- CONQUEST: som förut (fas 1).
- FRONTLINE: punkterna tas en i taget i ordningen B–A–C–E–D (FL_CHAIN). Start: Tide äger B+A, Ember E+D, C är öppen. Den som tar den öppna punkten flyttar fronten ett steg mot fienden, och nästa punkt blir neutral (dragkamp, båda kan vända striden). Den som tar fiendens sista punkt vinner direkt. Övriga punkter är låsta (hänglås i topplisten, ingen erövring). Spawn bara vid HQ eller egen punkt närmast fronten (inga squad-spawns). Bleed ×1,4, tidsgräns 7:00 (flest tickets vinner). Sim: 5:33, 7:00, 6:42 → snitt 6,4 min.
- VÅGOR (`src/waves.ts`): spelaren + 7 botar försvarar C, som byggs om med ringmur (4 portar), 4 torn och en kärnpylon (3000 HP). Våg n = 6 + 3n robotar från kartkanterna (max 26 samtidigt). Snabba skrot-robotar (små, ×1,55 fart, 45 HP) från våg 3, sköldrobotar (Heavy-sköld, 170 HP) från våg 6, fordon från våg 8 (buggy, tank från 10), boss-mech var 5:e våg (1500 + 150·n HP). Fiender skalar +15 % HP och +10 % skada per våg. Fiender inom 10 m från kärnan skadar den; kärnan 0 = OVERRUN.
- Butik 20 s mellan vågorna (scrap från kills + vågbonus): skada, magasin, pansar, cooldown, extra bot, kärnreparation, torn-turrets (max 4). Klick eller tangent 1–7, START WAVE för att börja direkt. Spelet fortsätter under butiken (ingen paus).
- Highscore (save.waveBest) visas på lägeskortet och slutskärmen. XP 200 + 50·n per avklarad våg.
- Beslut: robotar som fastnar (inte närmat sig fortet 5 m på 30 s) flyttas till en ny spawn, och mechen kliver över små hinder (stenar/murar r < 3 m) så bossen inte fastnar.
- Sim (botar + autopilot-spelare med auto-butik): når våg 16–17 innan kärnan faller (krav: minst 5).
- Test: `node tools/p4.cjs` (varje läge från meny till slutskärm, låsta punkter, spawnval, frontflytt, butik, boss), `node tools/modes.cjs <mode> <runs>`.

## Fas 5 – Kaos (klar)
- `src/buildings.ts`: ett tvåvåningsförråd av 3 m-block (2×2×2, ett dörrhål) bredvid A, B, D och E (punktsymmetriskt, inte i Vågor där fortet står vid C). Varje block 260 HP. Alla explosioner (raketer, granater, granater från tank, flyganfall, mech-raketer, helikopterraketer, kraschar) skadar blocken via game.explode. Trasigt block lossnar med fart och rotation, blocken ovanför tappar stödet och faller efter en kort fördröjning, studsar och lägger sig som låga ruiner (platta, mörka). Hela block är hinder (skydd, stoppar kulor och robotar); ruiner är gångbara (hindret tas bort), så navigeringen behöver inte byggas om.
- `src/heli.ts` + nytt fordonsslag 'heli' (HORNET GUNSHIP) i vehicles.ts: en per lag vid basen, 900 HP, respawn 50 s. Spelaren: W/S (även Space/Ctrl) höjd, A/D sidled, näsan följer musen (titta nedåt = framåt, Shift = full fart), vänsterklick nosgevär, X raketpar (0,9 s). Max 70 m höjd. Botar tar helikoptern, flyger på ~24 m höjd, cirklar mål och skjuter gevär + raketer. Nedskjuten i luften: snurrar, brinner, rök, faller och exploderar vid nedslag (skadar runt omkring), vraket brinner som andra fordon.
- Beslut: kulor gör 18 % skada på helikoptern (fordon och helikoptrar sköt annars ner varandra på ~10 s); raketer gör full skada, så raketgevär är motmedlet.
- `src/daily.ts`: 3 utmaningar per dag (lätt/medel/svår), valda med en hash av datumet så alla får samma dag och de byter vid midnatt (lokal tid). Lätt +1500 XP, medel +2500 XP, svår ger nästa låsta skin (eller 4000 XP om alla finns). Framsteg räknas live i matchen och betalas ut direkt med en banner; sparas i save.daily. Visas i garaget under ranken. Testparameter `?day=YYYY-MM-DD`.
- `src/chaos.ts` (bara grafik/ljud): jetpar sveper över ön var 25–45 s med jetljud, artillerieldsken på avlägsna stränder där smällen kommer efter avstånd/340 s (ljudhastighet), extra rökpelare vid horisonten. Följer Reduce motion.
- Buggfix på vägen: ljud från avlägsna raketer kunde kasta ett fel (exponentialRamp mot 0) som stoppade spel-loopen. Gain spärras nu över 0.
- Test: `node tools/p5.cjs` (hus sprängs ner till gångbar ruin, raketer skadar hus, spelaren flyger/strafar/skjuter raketer, nedskjutning → spinn → explosion → respawn, botar flyger helikoptrar, utmaningar skiljer per datum och är stabila, betalas ut, jetplan + artilleri, update() 0,32 ms). Alla OK.

## Verifiering (klar)
- `npx tsc --noEmit` och `npm run build` utan fel (zip 0,29 MB). Inga sidfel i fulla matcher av varje läge (`tools/modes.cjs`) eller i p1–p5.
- Sim (autopilot, botar): Conquest 4:38–5:01 (snitt 4,83 min). Frontline 5:13–7:00 (snitt ~6,5 min). Vågor: våg 16 båda körningarna (krav 5+).
- Stor strid (`tools/bigfight.cjs <port>`, 30 mot 30, flyganfall + Titan Mech + helikoptrar) mot versionen före rundan (2b63590): bildtid i SwiftShader 467 ms mot 517 ms före (mjukvarurendering, bara jämförbar sinsemellan), update() 1,35 ms mot 0,78 ms (av 16,7 ms budget). Inte märkbart sämre.
- Fixar under verifieringen: övergiven helikopter långt från plattan återställs efter 15 s; fordonsreservationer som hängde kvar på döda/omspawnade botar rensas; en bot som inte når sitt fordon på 12 s släpper det; väntande pilot spawnar direkt i cockpit; helikopterpiloter kan inte ta eller blockera punkter; vkills räknas bara för spelaren.
- Känt: i Frontline-simuleringarna vinner Ember (orange) ca 8 av 10, även med kartsidorna ombytta, utan helikoptrar/hus och redan i fas 4-versionen. Alltså en lagberoende skillnad i botlogiken som inte gäller Conquest (2–2). Orsaken är inte hittad; i riktigt spel styrs blått lag av spelaren, så effekten kan vara mindre. Nästa steg om det märks: jämföra squad-botarnas beteende (bara blått lag har squad).
- Skärmdumpar i shots/gameplay/ (granskade: garage med dagliga utmaningar, hus före/efter, helikopter i luften, raketer, stor strid).

## Efter rundan (användarönskemål 2026-12-13)
- Jetpack: håll Space (hoppknappen på mobil) för att flyga, tank 1,8 s, fylls på ~2,5 s på marken (långsammare i luften). X = boosthopp för 45 % av tanken. Bara spelaren har jetpack: Assault-botar har ingen ryggsäck och använder den aldrig. Test: `tools/jet.cjs`.
- Laddning: shaders kompileras med renderer.compileAsync medan laddskärmen syns, och laddskärmen ligger kvar tills första bilderna är ritade (ingen frusen meny). Tidsmarkörer i window.__bootT.
- Lagstrategi (`src/tactics.ts`): varje lags befälhavare ger botgrupperna (4 robotar) order var 8–11 s: ANFALL rakt på punkten, FLANK vänster/höger via en waypoint vid sidan av fiendens linje, ELDUNDERSTÖD (håller en plats ~40 m bakom med siktlinje, föredras av grupper med Rail/Marksman) och FÖRSVAR (sprider sig runt en hotad egen punkt). Primärfronten får dubbelt så många grupper som sekundärfronten. Varje robot får en egen plats i ordern så grupper fläktar ut. `tools/clump.cjs <port> <läge>` mäter klumpning: Conquest 24 % → 6 % av botarna i stora klungor (6+ inom 8 m), spridning 18 → 35 m, 3,3 → 5,6 områden per lag. Frontline var redan utspritt (6 %). Sim efter ändringen: Conquest 4:41–6:16 (snitt 5,45 min), Frontline 4:15 och 5:13.
- Skydd (2026-12-13): träd saknade träffyta helt, stenarnas cylinder var mindre/lägre än stenen och botarnas träffar kollade inte världen. Nu: träd (stam + krona som eget höjdintervall, `foliage` i ett 16 m-rutnät i terrain.ts) stoppar kulor och sikt för alla, stenarnas cylinder följer den synliga stenen, och en bots träff stoppas om terräng/sten/vägg/träd är i vägen mellan pipan och målet. Test: `tools/cover.cjs` (siktkontroll 1,4 µs). Conquest-sim 4:45–6:00.

### Ledningscentral + FPV-drönare (2026-12-13, användarens önskan)
- `src/command.ts`: bunker med kartskärm, antenn och holobord ~14 m från Tide-HQ. Gå fram till bordet, tryck F (mobil: bilknappen) så öppnas ledningskartan (striden fortsätter under tiden, som flyganfallskartan).
- Order till hela laget (inte trupp): ATTACK punkt (alla grupper dit, blandat anfall/flank/överblick), HOLD punkt (de flesta grupperna försvarar, en grupp fortsätter AI:ns front så laget inte står still), AUTO = tillbaka till AI-befälet i `tactics.ts`. En anfallsorder på en punkt som blir vår (10 s utan strid) blir automatiskt HOLD. Låsta punkter i Frontline går inte att anfalla. I Waves finns bara drönaren.
- FPV-drönare: 40 s batteri, 60 skott (22 skada, 36 i huvudet), W snabb / S långsam, mus styr. Exploderar (radie 7, 240 skada) när den träffar mark, träd, sten, fiende eller fordon, eller på F. Värmekamera: världen grå (CSS-filter på canvas), fienderobotar lyser vita (uFlash = 1). 45 s nedkylning. Spelarens kropp står kvar vid bunkern och kan bli skjuten (då slutar drönaren).
- Test: `tools/command.cjs [port]` (öppna, order, laget går dit, hold/auto, drönare skjuter/kraschar/rammar, inga fel).

### Vapenverkstad, riktiga vapen, pistoler, nya klasser (2026-12-13, användarens önskan)
- Ledningscentralen är BORTTAGEN igen (användaren ville hellre ha en klass). FPV-drönaren lever kvar i `src/fpv.ts` som förmåga för klassen **Drone Pilot** (X, var som helst, 40 s nedkylning). Bot-piloter skickar kamikazedrönare mot sitt mål (110 skada, radie 4,5 m, kan skjutas ner). Ny klass **Medic**: X ställer ut en lagningsfyr (7 s, radie 7 m, 16 hp/s åt alla egna). Botar fördelas jämnt över 6 klasser.
- Nya vapen efter riktiga modeller (bara modellbeteckningar, inga tillverkarnamn): AK-47, M4A1, MP5, M249, M870, SVD, M24. `kind` styr beteende/effekter (rifle/smg/lmg/scatter/dmr/rail), egna ljud per vapen.
- Sekundärvapen (pistoler), tangent 1/2 byter, E/3 granat/raket, mushjul går runt: M1911, M9, M93R (burst), .357 revolver, .50 hand cannon. Egen magasin + reserv per plats. Botar använder inte pistoler.
- Vapenverkstad (`src/attach.ts`, flik WORKSHOP i menyn, sparas i save.att per vapen): sikte (järnsikte, rödpunkt, holo, 3x, 8x; pistoler bara järn/rödpunkt), mynning (ljuddämpare = tyst + liten eld men lite kortare räckvidd; kompensator = -30 % rekyl), under pipan (vertikalt grepp, vinklat grepp = snabbare sikte, laser = bättre höftskott), magasin (förlängt +50 %, snabbt = -30 % omladdning). Modellen byggs med delarna (guns.ts `addAttachments`, nyckel "m4|o:x3|m:sup").
- Sikten genomgångna: alla inbyggda sikten borttagna och ersatta med gemensamma, tunnare sikten som sitter på samma siktlinje. Rödpunkt/holo närmare ögat (större fönster). Pistoler större och längre ut i bild. Test: `tools/sights.cjs` (99 bilder, alla vapen × alla sikten + höft), `tools/loadout.cjs`.
- p3 (killstreaks) blev mer slumpartad: fler klasser (kamikaze, lagning) påverkar mekens livslängd i testets strid. Inga fel i koden hittade.

## Feedback round 2026-12-13 (evening)
- Capture ring only shows while it matters: point not fully ours, or contested. Idle "SECURED" ring hidden.
- F next to a friendly vehicle driven by a bot: the bot climbs out and you take over ("F  Take over ...").
- Battle is frozen behind the start card; bots start when you press Deploy (autopilot tests still run).
- FPV drone: after the blast the camera stays ~1.3 s a few metres behind the explosion, then returns to your robot.
- Pause menu: CHANGE LOADOUT (counts as a death: ticket, death stat, 3 s respawn, no kill for anyone) opens the REDEPLOY screen with loadout + deploy map.
- Test: tools/fixes6.cjs.

## Feedback round 2026-12-13 (night)
- FPV thermal camera is weather-independent: fog pushed to 260-1600 m and rain hidden while flying; the grade pass draws the world dim grey and enemy robots (HDR magenta sentinel from robot.ts, LOD models included) white hot with a bloom halo. tools/dronestorm.cjs makes storm/fog/sunset shots.
- Sound: voice budget in audio.chain (far voices dropped first when many are live) so big fights can't overload the audio thread; the AudioContext resumes itself after being suspended/interrupted. Drone rotor buzz (own drone + nearest bot kamikaze, panned). tools/audio6.cjs (graph logic; headless can't measure real dropouts).
- Titan Mech / buggy MG: player bullets go from the muzzle to the point under the crosshair (tighter spread for the player).
- New kill streaks: ARTILLERY (6, map pick, 12 shells), EMP BLAST (8, 55 m: enemy guns/vehicles dead 6 s, enemy drones drop; the player hit by one sees a flicker + can't fire), ORBITAL LASER (12, map pick, beam walks 26 m over 6 s). Bots call them in too. tools/streaks2.cjs.
