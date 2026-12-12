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
