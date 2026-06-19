---
name: Pokemon game multi-map system
description: Architecture decisions for the multi-map overworld system in the pokemon-game artifact.
---

## Map transition system
- When player walks off edge of map, `isOutOfBounds(nx, ny)` returns true in OverworldScene
- OverworldScene calls `onEdgeReached(dx, dy)` callback instead of blocking movement
- GameRoot handles `onEdgeReached` by reading `mapData.connections`, finding the matching direction, loading new map ID, and repositioning player to `targetX/targetY` from the connection

## Sprite transparency (pngjs)
- pngjs is at: `/home/runner/workspace/node_modules/.pnpm/pngjs@7.0.0/node_modules/pngjs/lib/png.js`
- Background color identified by top-left pixel (±12 tolerance)
- Brendan walking sprite: 144×32, 4-bit colormap, BG color was #73C5A4 (115, 197, 164)
- Pokemon front sprites: all extracted from `/tmp/pokeemerald/pokeemerald-master/graphics/pokemon/{name}/front.png`
- Sprites saved to `public/sprites/{lowercase_name}.png`

## Map JSON format
Each map file in `public/maps/` has: `width, height, cells[], name, encounterMap, connections[], npcs[], warps[]`
- `connections[].targetX/targetY` = where player spawns when entering that map
- Route 101 is still `public/route101_map.json` (legacy, no npcs/connections in file — added via `map_loader.ts` LEGACY_* constants)

## NPC interaction
- Press Z/Space/Enter while facing NPC to trigger dialog
- `tryInteract()` in OverworldScene checks tile in front of player facing direction
- NPCs with `action: "heal"` open PokemonCenter modal, `action: "mart"` opens Mart modal, `action: "give_item"` grants item

**Why:** The isPassable check formerly returned false for out-of-bounds, which prevented map transitions entirely. The new approach detects out-of-bounds separately and routes to the transition handler.
