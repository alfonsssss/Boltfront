# Omslag och film till CrazyGames

Färdiga omslag: `covers/` (1920x1080, 800x1200, 800x800, bara titeln som text). Filmerna (samma film, 1920x1080 och 1080x1620, 30 bilder/s, inget ljud) ligger i projektets delade mapp och på Macen i `Marknadsforing`, inte i repot.

Omslagen (kräver `pip install bpy pillow` och `/tmp/guns.blend` från `tools/blender/build.sh guns`)
1. `python3 marketing/cover/fire.py <mapp>/f1.png 3 .1` och `... f2.png 8 0`: eldkloten.
2. `python3 marketing/cover/scene.py <land|port|square> hero 100 48 <mapp>/p_<format>.png`: hjälten, drönaren och väggbitarna, med spelets egna modeller.
3. Kopiera `cover/env.jpg` (en bild ur spelet) till samma mapp och kör `node marketing/cover/title.cjs <mapp> marketing/covers`.

Filmen (spelet spelar på riktigt, skriptet håller i tangenterna)
1. `npm run dev` (port 5230).
2. `node marketing/film/rec.cjs <scen> <bredd> <höjd> <rot>/<land|port>/<scen>` för varje scen i `film/shots.js`. Högst två åt gången, runt en halvtimme för allt. Lägg till `5 80` sist för ett snabbt prov med var femte bild.
3. `python3 marketing/film/cut.py <rot>/land marketing/covers/cover-landscape-1920x1080.png ut.mp4 1920 1080` (klipplistan står överst i filen).
