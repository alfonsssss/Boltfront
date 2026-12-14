#!/bin/sh
# Rebuild the weapon models: Blender (bpy) -> raw glb -> meshopt-compressed public/models/guns.glb (+ guns.blend to edit/inspect)
# needs: python with bpy (pip install bpy, Python 3.11) or BLENDER=/path/to/blender, and node (npx @gltf-transform/cli)
set -e
cd "$(dirname "$0")/../.."
mkdir -p .models public/models
if [ -n "$BLENDER" ]; then "$BLENDER" -b -P tools/blender/guns.py -- .models/guns-raw.glb .models/guns.blend
else ${PYTHON:-python3} tools/blender/guns.py .models/guns-raw.glb .models/guns.blend; fi
npx -y @gltf-transform/cli@4 meshopt .models/guns-raw.glb public/models/guns.glb
ls -l public/models/guns.glb
