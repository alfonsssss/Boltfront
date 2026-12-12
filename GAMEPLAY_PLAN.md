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
