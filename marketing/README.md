# Marketing: CrazyGames covers and preview videos

Finished files
- `covers/cover-landscape-1920x1080.png`, `covers/cover-portrait-800x1200.png`, `covers/cover-square-800x800.png`: only the game title as text (CrazyGames rule).
- `video/preview-landscape-1920x1080.mp4`, `video/preview-portrait-1080x1620.mp4`: 30 fps, about 16 s, no sound, no cursor, first frame = the cover.

How they are made (everything is the real game, scripted, nothing painted over)
1. `npm run dev` (port 5230).
2. `node marketing/tools/rec.cjs <shot> <w> <h> <frames> <outDir> [every]` plays one scripted shot from `tools/shots.js`
   (fpv, tank, air, heli, swarm, squad, cover) with a stepped 30 fps clock and saves JPEG frames. About 3 s per 1080p frame on CPU.
3. Covers: `rec.cjs cover 1920 1080 19 <dir> 100` (also 1600x1600 and 1600x2400), copy frame 18 to `plates/`, then `node marketing/tools/title.cjs`.
4. Videos: `python3 marketing/tools/cut.py <framesRoot> <cover.png> <out.mp4> <W> <H>` (cut list at the top of the file).
