# Ljud + meny: beslut och status

> 2026-12-14: only part B (menu) was merged into main, at the user's request. Part A (sample-based sound engine) stays on branch claude/project-thread-214x5g; main keeps the procedural audio (src/audio.ts), now with master/effects/music volume (setVolumes).

Uppdraget: A) realistiskt ljud (skott, explosioner och allt annat), B) en ren huvudmeny uppdelad i separata skärmar.
Gameplay, vapenvärden, AI, progression och sparformat är orörda; sparfilen har bara fått ett nytt fält (`vol`, se A4).

**Startpunkt.** `git commit -am "före ljud+meny"` gav "nothing to commit" (arbetsträdet var rent efter förra PR:en), så
startpunkten är i stället git-taggen `fore-ljud-meny` på commit `f407b89`. `git diff fore-ljud-meny` visar allt som ändrats.

---

## Del A: realistiskt ljud

### Källor: inga inspelningar ännu

`~/Boltfront/sfx-source/` fanns inte på datorn (kollat på `C:\Users\thims\Boltfront\sfx-source`), och det fanns inga
inspelningar någon annanstans heller. Därför:

1. **Varje ljudplats** (116 st, listade i `tools/audio/slots.json`) har en offline-rendering från
   `tools/audio/sfx.py` (Pedalboard: syntes i lager som riktiga inspelningar, mastrad med kompressor/EQ/reverb/limiter).
   Det är "syntes-fallbacken" i byggsteget: den ersätts automatiskt slot för slot när en inspelning finns.
2. **Runtime-syntesen** (de gamla brus- och oscillatorrösterna) finns kvar som sista reserv om en fil inte laddas.
3. När du lägger WAV-filer i `~/Boltfront/sfx-source/` (undermappar går bra) och kör `npm run sfx` väljer skriptet
   filer efter namn och längd och skriver om listan nedan. `node tools/build-sfx.mjs --list` visar valen utan att bygga.

### Byggsteget: `tools/build-sfx.mjs` (`npm run sfx`)

- Läser `tools/audio/slots.json` (plats, kategori, antal varianter, loop, stereo, förladdning).
- Väljer inspelningar efter filnamn: varje del av platsnamnet måste finnas i filnamnet (med synonymer, t.ex.
  `ak47`/`m4` = rifle, `near`/`closeup` = close, `concrete` = stone, `sprint` = run). En fil som nämner ett annat
  värde av samma sort (`ak47_far.wav` för `rifle_close`) väljs inte. Filer som bara säger vapnet (`ak47_01.wav`)
  räknas som nära skott; `boots_sand.wav` räknas som gång. Längden ska passa kategorin. Bäst poäng vinner, max så
  många varianter som platsen har. Konservativt: hellre ingen inspelning än fel inspelning.
- ffmpeg: klipper tystnad i början (-50 dB) och slutet (-62 dB) (inte för loopar), mixar till mono (ambiens stannar
  stereo), samplar om till 44,1 kHz. Därefter normaliseras nivån per kategori (toppnivå + RMS-tak för korta ljud,
  BS.1770-loudness för ambiens), korta fades, och loopar får en sömlös crossfade. Export MP3 96 kbps till
  `public/sfx/`, manifest i `public/sfx/manifest.json`.
- **Safari:** MP3 avkodas av Safari (WebKit) med systemets avkodare, och alla filer är vanlig MPEG-1 Layer III.
  Safari gick inte att köra i molnmiljön, så det är inte testat i Safari; det är testat i Chromium. Om Safari mot
  förmodan krånglar: `node tools/build-sfx.mjs --m4a` bygger AAC i stället (spelet läser filnamnen ur manifestet).
- MP3-kodaren lägger till några ms tystnad; spelet klipper varje buffer till exakt längd ur manifestet, så loopar
  hackar inte.

### Laddning

- Spelet hämtar manifestet direkt vid start. Platser märkta `pre` (vanligaste ljuden: rifle, fotsteg på sand/gräs/jord,
  nära explosioner, träff, kulor, omladdning m.m.) plus spelarens eget primär- och sekundärvapen laddas först.
- Resten laddas i bakgrunden 1,5 s efter att det viktiga är klart (medan menyn visas).
- Avkodning sker i en `OfflineAudioContext`, så den kan börja innan spelaren klickat (ingen konsolvarning).
- Total storlek: se blocket nedan (budget 4 MB).

### Motorn: `src/sfx/`

| Fil | Innehåll |
|---|---|
| `bank.ts` | manifest, hämtning, AudioBuffer-cache, prioriterad laddning, variant-rotation (aldrig samma två gånger i rad) |
| `engine.ts` | bussar, limiter, rum per karta, lyssnare, röstpool (max 32), ocklusion, tinnitus, testmätare |
| `sounds.ts` | alla spelljud: vapen i lager, kulor, träffytor, hylsor, omladdning, explosioner, kängor, fordon, ambiens, UI |
| `surface.ts` | vilken yta som finns under en punkt (terräng, strand, vatten, berg, däck, brygga, byggnad) |

- **Röster:** max 32 samtidigt. Varje ny röst har prioritet = (egna/UI-ljud +100) + 60 × uppskattad nivå hos
  lyssnaren (+ bonus för explosioner/fordon). När poolen är full tar den nya rösten platsen från den lägsta (snabb
  15 ms fade) eller tappas. De gamla röst-hackarna (`live`-listan med avståndsgränser) är borttagna.
- **Bussar:** Master → limiter (−4 dB, 20:1, 1 ms) → mjuk klippare som aldrig når full skala.
  Under Master: Effekter (värld + egna), Musik, Ambiens, UI. Världsbussen har lätt buss-kompression och duckas av stora
  explosioner; egna bussen (spelarens vapen, träffar, omladdning) duckas aldrig, är lite starkare och har +3 dB bas.
- **Panorering:** `PannerNode` med HRTF för de 4 närmaste ljuden inom 15 m, equalpower för resten (HRTF är en
  faltning per röst; fler än 4 samtidigt gav märkbar CPU i stresstestet). Avståndsdämpning och lowpass sköts per röst.
- **Ljudhastighet:** behållen som förut: start fördröjs `min(0,35 s, avstånd / 343)`.
- **Ocklusion:** när en röst startar görs en raycast (`lineOfSight`: terräng + byggnader + stenar + vegetation) mot
  källan; var 4:e bildruta kontrolleras upp till 6 röster till. Blockerad källa: lowpass ner till 1200 Hz och −6 dB.
  Resultat cachas per 4 m-ruta i 20 bildrutor, max 4 nya raycasts per bildruta när ljud startar.
- **Rum per karta:** fyra förinställningar med genererade impulssvar. Spelet har bara **en ö med fyra väder**
  (Sunset Island, Volcano Isle, Canyon Run och Snow Pass finns inte), så förinställningarna kopplas till vädret tills
  fler kartor finns:

  | Förinställning | Ljud | Används för |
  |---|---|---|
  | `island` (Sunset Island) | kort eko, 1,0 s | Sunset |
  | `volcano` (Volcano Isle) | kort, lite stenigare eko, 1,2 s | Moonless Night |
  | `canyon` (Canyon Run) | långt eko + slapback 0,31 s med återkoppling | Storm |
  | `snow` (Snow Pass) | dämpat: kort svans, diskanten sänkt 5 dB | Morning Mist |

### A2: vapen i lager

Vapentyper och vilka vapen som använder dem (varje vapen har egen tonhöjd/nivå ovanpå typen):

| Typ | Vapen |
|---|---|
| pistol | M1911, M9, M93R, .357 revolver (lägre, starkare), .50 hand cannon (lägst, starkast) |
| rifle | AK-47 (lägre, tyngre), M4A1, Pulse Rifle |
| smg | MP5, Storm SMG (ljuddämpat: `suppressed_close`) |
| carbine | Trident Carbine |
| lmg | M249, Heavy Repeater, fordonens kulsprutor |
| shotgun | M870, Scatter Cannon (pumpen hörs efter varje egen skott) |
| dmr | SVD, Volt Marksman |
| sniper | M24 (slutstycket dras efter varje eget skott), Rail Lance (`rail_close`) |
| rocket | raketgevär, helikopterns och mechens raketer |
| grenade | sprint, bygel och kast (`grenade_close`); smällen är explosionsljudet |

- **close** (0–30 m): 3 varianter per typ, roteras, ±4 % slumpad tonhöjd.
- **mech** (0–15 m, spelarens eget vapen alltid): avtryckare, slutstycke/slide fram och tillbaka, fjäder, hylsan ut.
- **distant** (30–150 m): dovare smäll, mer eko. Crossfade mot close mellan 20 och 40 m (lika effekt).
- **far** (150 m+): dovt bom med lång svans. Crossfade mot distant mellan 130 och 170 m.
- **tail:** rumsekot per karta (se ovan). Automatvapen (rifle, smg, carbine, lmg) spelar en loopad ekosvans under
  salvan som tonar ut ~0,3 s efter sista skottet, och varje nytt skott klipper förra skottets svans, så svansarna
  staplas inte. Gäller både spelaren och varje bot (nyckel per skytt).
- **Egna skott:** egna bussen: lite starkare, mer bas, centrerat. **Andras:** positionerade (HRTF/equalpower).
- Botarnas skott hörs nu upp till 300–600 m beroende på vapen (förut bara inom 150 m, 60 % av skotten).
  Röstpoolen sållar.

### A3: övrigt

- **Kulor:** fiendekulor inom 3 m från huvudet (förut 2,5 m): överljudsknall (`crack`) för gevär, kulsprutor och
  prickskyttevapen, visslande `whizz` för pistol, kpist och hagel.
- **Träffljud per yta:** jord, sand, sten, metall, trä, vatten, snö och kropp (`impact_body`), plus rikoschett ibland på
  sten/metall. Ytan läses från terrängen (strand < 2,6 m, vatten, branter/höjder = sten, gräs/jord i fläckar, trampad
  jord vid flaggorna) och från landmärken (fartyg/raffinaderi/radar = metall, hamnen = trä, byggnader = sten).
  Lådor/staket = trä, tunnor = metall, glas = sten. Hitmarker och headshot-ding är kvar som stiliserade UI-ljud.
- **Hylsor:** spelarens och botars inom 10 m landar 0,4–0,6 s efter skottet: mässing på gräs/jord/sand (dovt),
  sten (klirr), metall/trä (ringande); hagelpatroner för sig; inget ljud i vatten.
- **Omladdning,** tajmad mot vapnets animation (magasinet glider ut 0–45 %, är ute till 75 %, sitter i vid 100 %):
  gevär `mag ut` 8 %, `mag in` så att klicket landar vid ~92 %, laddhandtag bara vid tomt magasin; pistol med slide
  vid tomt; revolver med patroner; LMG med lucka upp, låda ut/in, lucka ner; prickskytt med slutstycke; hagel med en
  patron per saknat skott och pump vid tomt; raketgeväret laddas om hörbart. Torrt klick när magasinet är tomt.
- **Explosioner:** nära (skarp smäll + sub-bas + skräp som regnar ner), medel och långt bort (dovt rullande), med
  crossfade 25–55 m och 110–170 m. Under 10 m: kort tinnituspip och lowpass på effektbussen i ~0,8 s (egna ljud
  dämpas mindre). Musik och ambiens duckas.
- **Fotsteg:** kängor med häl + tå + yta för sand, gräs, jord, sten, metall, trä, snö och vatten, separat gång och
  spring, landning per yta, och utrustning som skramlar vid spring. De gamla metallrobotstegen är borta (även
  reservsyntesen är nu en känga). Mechen har egna tunga steg.
- **Fordon:** motorloopar med tonhöjd efter fart: buggy (fyrcylindrig), stridsvagn (diesel + band med gnissel och
  länkar), helikopter (rotor, stjärtrotor, turbin), mech (servon). Jetplanet följer planets position med Doppler.
  **Båt finns inte i spelet** (renderad men skeppas inte).
- **Ambiens:** vind (starkare i storm, svagare i dimma), vågor nära kusten, regn i storm, fåglar när det är lugnt,
  åska i storm. Strider på avstånd: ett lågt mullrande lager vars styrka följer hur många som skjuter (skott långt bort
  väger mest). Snöblåst och lavabubbel är renderade men skeppas inte (kartorna finns inte).

### A4: inställningar

Nya fält i sparfilen: `vol: { master, fx, music }` (0–1, standard 0,8 / 1 / 0,6). Gamla `sound` (ljud av/på) och
`music` (musik av/på) finns kvar och respekteras. Ambiens följer Effekter-reglaget. Reglagen sitter i
Inställningar (hemskärmen och pausmenyn, samma modal). Musik-reglaget på 0 betyder musik av (`music` sätts då till false).

### Ljudfiler

<!-- sfx:begin -->
_Byggd 2026-12-14 21:36 UTC av `npm run sfx`: 113 platser, 2.40 MB MP3 (budget 4 MB)._

**Inspelningar som används** (0 filer från `~/Boltfront/sfx-source`):

- inga ännu: mappen var tom eller fanns inte

**Platser som saknar inspelning** (113 st; de spelar Pedalboard-renderingen från tools/audio/sfx.py, och runtime-syntesen om även den saknas). Döp en WAV efter platsen, t.ex. `pistol_close_01.wav`, `shotgun_far.wav`, `step_grass_run_2.wav`, och kör `npm run sfx`:

`pistol_close`, `pistol_mech`, `pistol_distant`, `pistol_far`, `rifle_close`, `rifle_mech`, `rifle_distant`, `rifle_far`, `rifle_tail`, `smg_close`, `smg_mech`, `smg_distant`, `smg_far`, `smg_tail`, `carbine_close`, `carbine_mech`, `carbine_distant`, `carbine_far`, `carbine_tail`, `lmg_close`, `lmg_mech`, `lmg_distant`, `lmg_far`, `lmg_tail`, `shotgun_close`, `shotgun_mech`, `shotgun_distant`, `shotgun_far`, `dmr_close`, `dmr_mech`, `dmr_distant`, `dmr_far`, `sniper_close`, `sniper_mech`, `sniper_distant`, `sniper_far`, `rail_close`, `suppressed_close`, `rocket_close`, `rocket_distant`, `rocket_far`, `grenade_close`, `whizz`, `crack`, `impact_dirt`, `impact_sand`, `impact_stone`, `impact_metal`, `impact_wood`, `impact_water`, `impact_snow`, `impact_body`, `ricochet`, `casing_grass`, `casing_stone`, `casing_metal`, `shell_grass`, `shell_stone`, `reload_rifle_out`, `reload_rifle_in`, `reload_rifle_charge`, `reload_pistol_out`, `reload_pistol_in`, `reload_pistol_slide`, `reload_lmg_open`, `reload_lmg_close`, `reload_bolt`, `reload_pump`, `reload_shell`, `reload_rocket`, `dry_click`, `explosion_close`, `explosion_mid`, `explosion_far`, `debris`, `step_sand_walk`, `step_sand_run`, `land_sand`, `step_grass_walk`, `step_grass_run`, `land_grass`, `step_dirt_walk`, `step_dirt_run`, `land_dirt`, `step_stone_walk`, `step_stone_run`, `land_stone`, `step_metal_walk`, `step_metal_run`, `land_metal`, `step_wood_walk`, `step_wood_run`, `land_wood`, `step_snow_walk`, `step_snow_run`, `land_snow`, `step_water_walk`, `step_water_run`, `land_water`, `gear`, `mech_step`, `veh_buggy`, `veh_tank_engine`, `veh_tank_tracks`, `veh_heli`, `veh_mech_servo`, `veh_jet`, `amb_wind`, `amb_waves`, `amb_rain`, `amb_battle`, `amb_bird`, `thunder`

**Skeppas inte** (renderas av sfx.py men kartan/fordonet finns inte i spelet än): `veh_boat`, `amb_snow`, `amb_lava`
<!-- sfx:end -->

---

## Del B: huvudmenyn

### Struktur: `src/menu/`

| Fil | Innehåll |
|---|---|
| `router.ts` | Skärmstack: `go()`, `back()`, `home()`, `refresh()`, en modal ovanpå. Tillbaka-knapp uppe till vänster och **Backspace** som genväg (aldrig Escape). Fade + slide 200 ms (av med "Minska rörelse"). |
| `ctx.ts` | `MenuCtx`: det menyn behöver från spelet (spara, välja utrustning, bygga om striden, starta, ljud). |
| `common.ts` | Namn, låsetiketter, statistikstaplar, ikoner (inline-SVG) och lägesillustrationerna. |
| `home.ts` | Hemskärmen. |
| `mode.ts`, `map.ts` | Spela-flödet ("Ändra"): läge, sedan karta + väder + Avancerat + DEPLOY. |
| `loadout.ts`, `skins.ts`, `workshop.ts`, `challenges.ts` | Var sin skärm. |
| `settings.ts` | Inställningsmodalen (används från hem och paus). |
| `pause.ts` | Pausmenyn i samma stil. |
| `respawn.ts` | Den kompakta loadouten på döds-/deployskärmen (oförändrat beteende, flyttad ut ur main.ts). |
| `menu.css` | Stilen. |
| `index.ts` | Kopplar ihop skärmarna (`createMenu`). |

`main.ts` har bara kvar spelstart, striden, döds-/segerskärmarna, flygräd-kartan och butiken i Vågor. Spartypen flyttade
till `src/save.ts` (samma fält, samma nyckel `boltfront_v1`; inga nya fält behövdes för menyn: läge, väder och
stridsinställningar fanns redan i sparfilen).

### Beslut

- **Engelsk text i menyn.** Spelet är på engelska och CrazyGames-publiken är internationell, så SPELA = **PLAY**,
  "← Tillbaka" = **← BACK**, "Ändra" = **CHANGE**, "Klar" = **DONE** osv.
- **En karta.** Spelet har en ö (ingen Volcano Isle, Canyon Run eller Snow Pass), så kartskärmen visar ett stort kort
  med öns miniatyr (samma bild som deploy-kartan) i stället för fyra kort. Ön heter **Sunset Island** i menyn. Vädret
  (Slumpa/Solnedgång/Dimma/Storm/Natt) är segmentknappar; väder byter ljus, stämning och rumsljud (se A2-tabellen).
  Fler kartor vore ny gameplay och ingår inte.
- **Ett klick in i spelet.** PLAY startar direkt med senaste läge och väder. Ny profil = Conquest på Sunset Island med
  slumpat väder. Striden är redan byggd bakom menyn, så klicket startar på en gång.
- **Striden byggs om bara när det behövs.** Byte av läge eller stridsinställning markerar striden som ändrad; den byggs
  om en gång vid DEPLOY eller när man kommer tillbaka till hem (förut byggdes den om vid varje klick).
- **Ljudet startar vid första klicket i menyn** (en användargest), så knappklick, reglage och menymusiken hörs redan
  innan första striden. CrazyGames-muten (`Platform.muted`) gäller som förut.
- **Textstorlek.** Menyn har basstorlek `max(13px, 16px × skala)`, där skala = min(bredd/1280, höjd/720). Vid 800×450
  är basen 13 px och ingen text i menyn är mindre än 13 px (kontrolleras av `tools/menushots.cjs`).
- **Knappar.** Minst 44 px höga på touch-enheter (`body.is-touch`), minst 36 px på dator. Alla har hover- och
  nedtryckt-läge (lyfts / trycks ner med skuggan) och tydlig fokusram.
- **Ön bakom menyn** är den riktiga striden (samma som förut), lätt suddig via `backdrop-filter: blur(5px)`.
- **Förhandsvisningar.** `preview.ts`: vapenbilderna renderas större (300×150) och en canvas med `data-spin="1"`
  roterar. Soldatbilden tar nu `data-kit` (klassutrustning, t.ex. jetpack) och `data-skin`, och cachar en modell per
  skin och klass så att två bilder samtidigt aldrig bygger om varandra.
- **Låst utrustning.** Klickar man på något låst visas det ändå till höger (namn, statistik, "Unlocks at rank N"),
  men det utrustas inte (nekande ljud + skak, som förut).
- **Dödsskärmen** behåller sin kompakta loadout med flikarna LOADOUT/WORKSHOP/SKINS under deploy-kartan (den är en
  del av striden, inte huvudmenyn).

### Skärmarna

- **Hem:** logga + stor soldat (vald klass, skin och primärvapen) som långsamt roterar till vänster; kompakt rankmätare
  och chip "NEXT UNLOCK" högst upp; PLAY, raden "Conquest · Sunset Island · Random weather · CHANGE" och knapparna
  LOADOUT, SKINS, WORKSHOP, CHALLENGES (badge "1/3"), SETTINGS till höger. Inget skrollar.
- **Läge:** tre stora kort med illustration och en mening var (Vågor visar bästa våg). Klick på ett kort sparar och går
  vidare till kartan.
- **Karta:** ökortet, väder, MODE-rutan, hopfälld "Advanced battle settings" (lag, svårighet, tickets, längd, fordon)
  och DEPLOY nere till höger.
- **Loadout:** flikar CLASS · PRIMARY · PISTOL · GADGET (fliken visar vad som är valt), rutnät med max 4 kort per rad,
  stor 3D-bild + namn, beskrivning, fakta, statistik och förmåga till höger, DONE tillbaka till hem.
- **Skins:** rutnät med färgprover, soldaten i vald/tittad skin till höger, krav för låsta.
- **Workshop:** primär/pistol, stor bild, statistik som följer tillbehören, tillbehören i grupper till höger.
- **Utmaningar:** dagens tre som stora kort (svårighet, text, stapel, siffror, belöning) och tid kvar till nya.
- **Inställningar (modal):** Ljud (ljud på/av, Master, Effekter, Musik), Kontroller (känslighet + tangentlista på
  dator), Spel (skadesiffror, minska rörelse), Standardväder.
- **Paus:** samma kortstil: RESUME, SETTINGS (samma modal), CHANGE LOADOUT (räknas som död), RESTART, MAIN MENU.

### Skärmdumpar och kontroller

`node tools/menushots.cjs [port]` tar alla skärmar vid 1280×720 och 800×450 (DPR 1) till `shots/menu-after/`
(mappen `shots/` är git-ignorerad sedan tidigare, så bilderna ligger lokalt och bifogas i tråden; kör skriptet igen för
att få dem på din dator). För varje skärm kontrollerar skriptet att inget element sticker ut ur bilden (utom inuti en
egen skrollruta), att ingen text är under 13 px, att ingen text klipps med "…", att knappar är minst 36 px (44 px på
touch) och att hemskärmen inte har något som skrollar. Det trycker också Backspace (stänger inställningar, går från
loadout till hem), klickar PLAY en gång (striden startar direkt) och öppnar pausmenyn + inställningar.

Bilder: `home-new` (ny profil), `home`, `mode`, `map`, `map-advanced`, `loadout-class`, `loadout-primary`,
`loadout-pistol`, `loadout-gadget`, `skins`, `workshop`, `challenges`, `settings`, `pause`, `pause-settings`, i båda
storlekarna. Egna skrollrutor finns bara där listan är lång: vapenrutnätet (14 vapen), skins (21), tillbehören i
Workshop och Avancerat på kartskärmen vid 800×450.

`tools/mainmenu.cjs` (uppdaterad för nya menyn): paus → MAIN MENU visar hem, seger → MAIN MENU visar hem och nästa strid
behåller utrustningen, dödsskärmen har kvar LOADOUT/WORKSHOP/SKINS. Alla OK. De gamla testskripten som klickar `.go`
fungerar fortfarande (PLAY och RESUME har kvar klassen `go`).

---

## Verifiering

Körd 2026-12-14 mot dev-servern (headless Chromium med mjukvaru-GPU, alltså långsammare än en riktig dator).

1. **Build och typer.** `npm run build` (tsc --noEmit + vite build + zip) går igenom utan fel. Konsolen: inga fel från
   spelet; det enda felet är att CrazyGames-SDK:t inte kan laddas i testmiljön (nätverket blockerar
   sdk.crazygames.com, `ERR_TUNNEL_CONNECTION_FAILED`), vilket inte händer på CrazyGames.
2. **Menyskärmdumpar.** 30 bilder i `shots/menu-after/` (15 skärmar × 2 storlekar), alla tittade på.
   `tools/menushots.cjs`: ALLA OK vid både 1280×720 och 800×450: hemskärmen skrollar inte, inget sticker ut, ingen text
   under 13 px, ingen text klipps, ett klick på PLAY startar striden, Backspace backar och stänger inställningar.
3. **Ljudtest, 60 s stor strid** (`node tools/audiotest.cjs 5230 60`, 22 mot 22 soldater + 40 extra skyttar 5–260 m
   bort, ~56 skott/s, granater och fotsteg):

   | Mått | Resultat |
   |---|---|
   | `__voicesMax` (mest röster samtidigt) | 32 av taket 32 (1 224 avlägsna ljud fick vänta/släpptes och 1 326 stals av viktigare ljud, som avsett) |
   | `__audioLevel` topp (RMS efter limitern) | 0,166 (fönstertopp 0,386) |
   | Utgångstopp (mätar-worklet) | 0,792 = −2,0 dBFS |
   | Klippta samplingar | 0 |
   | Ljudtråden mot klockan | 1,001 i snitt, sämsta 2 s 0,974 (ingen hörbar dropout; utan ljud alls är samma maskin 0,992) |
   | Ljudbanken | 210 av 210 filer laddade, 0 saknas |

   Manifestet: 113 platser, 210 filer som alla finns i `public/sfx/`, `missing` är tom. Alla platser spelar
   renderingar tills inspelningar läggs i `~/Boltfront/sfx-source/` (listan ovan). `veh_boat`, `amb_snow` och
   `amb_lava` skeppas medvetet inte.
4. **Buildstorlek** (`dist/` efter `npm run build`):

   | Del | Storlek |
   |---|---|
   | `sfx/` (210 MP3 à 96 kbps + manifest) | 2,54 MB (2,42 MiB), under budgeten 4 MB |
   | `models/` (vapnen från Blender) | 1,42 MB (1,36 MiB) |
   | `assets/` (JS 1,07 MB / gzip 313 kB, CSS 81 kB, typsnitt) | 1,27 MB (1,21 MiB) |
   | **Totalt `dist/`** | **5,23 MB (4,99 MiB)** |
   | `boltfront-crazygames.zip` | 3,53 MB (3,37 MiB) |
