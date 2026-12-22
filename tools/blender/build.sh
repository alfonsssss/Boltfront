#!/bin/sh
# Rebuild all models: Blender (bpy) -> raw glb -> meshopt-compressed public/models/*.glb. Usage: build.sh [guns|kit|soldier|vehicles ...] (default all)
# needs: python with bpy (pip install bpy) or BLENDER=/path/to/blender, and node (npx @gltf-transform/cli)
set -e
cd "$(dirname "$0")/../.."
mkdir -p .models public/models
run() { if [ -n "$BLENDER" ]; then s=$1; shift; "$BLENDER" -b -P "$s" -- "$@"; else ${PYTHON:-python3} "$@"; fi; }
pack() { npx -y @gltf-transform/cli@4 meshopt ".models/$1-raw.glb" "$2"; ls -l "$2"; }
for w in ${*:-textures guns kit}; do case $w in
  textures) ${PYTHON:-python3} tools/blender/textures.py public/textures/surfaces.webp ;;
  guns) run tools/blender/guns.py .models/guns-raw.glb .models/guns.blend; pack guns .models/guns.glb; node tools/split.mjs guns ;;
  soldier) run tools/blender/soldier.py public/models/soldier.bin ;;
  kit) run tools/blender/kit.py .models/kit-raw.glb src/kit.json; pack kit .models/kit.glb; node tools/split.mjs kit ;;
  *) run "tools/blender/$w.py" ".models/$w-raw.glb"; pack "$w" "public/models/$w.glb" ;;
esac; done
