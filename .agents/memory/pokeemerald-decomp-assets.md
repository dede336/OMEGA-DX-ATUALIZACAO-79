---
name: pokeemerald decomp asset extraction
description: How to correctly parse pokeemerald binary assets for the Pokémon game engine
---

## Metatile Attributes Format

`metatile_attributes.bin` is **2 bytes per metatile** (NOT 4), covering 512 primary metatile slots (1024 bytes total).

```python
val = struct.unpack_from('<H', data, i*2)[0]
behavior = val & 0xFF       # low byte = behavior byte
encounter = (val >> 12) & 0x3  # bits 12-13 = encounter type (0=none,1=land,2=water)
```

**Why:** The 4-byte interpretation gives wrong offsets and misses the grass behavior.

## Key Behavior Values

- `0x00` = normal walkable (no encounter)
- `0x02` = MB_TALL_GRASS (triggers wild land encounter) ← Route101 grass
- `0x10`, `0x15`, `0x17` = various special terrain in later routes

## Map Binary Format

`map.bin` stores `uint16` per cell:
```python
metatile_id = val & 0x3FF   # bits 0-9 (0-511=primary, 512-1023=secondary)
collision   = (val >> 10) & 0x3  # bits 10-11 (0=passable, 1=impassable)
elevation   = (val >> 12) & 0xF  # bits 12-15
```

## Tileset Structure

- Primary (general): metatile IDs 0-511, `data/tilesets/primary/general/`
- Secondary (per-map): metatile IDs 512-1023, `data/tilesets/secondary/<name>/`
- Route101 uses `gTileset_Petalburg` secondary = `data/tilesets/secondary/petalburg/`
- `metatiles.bin`: 16 bytes per metatile (8 × 2-byte tile slots: 4 bottom layer + 4 top layer)
- Each tile slot: bits 0-9=tile index, bit 10=hflip, bit 11=vflip, bits 12-15=palette index
- Metatile atlas: 32 cols × N rows, each cell 16×16px

## Palettes

JASC-PAL format: header 3 lines, then RGB triplets. Apply per-tile palette (slot bits 12-15).
Primary tileset has 16 palettes (00-15.pal), same for secondary.

## tiles.png Pixel Format

tiles.png is **4bpp indexed PNG** (bitDepth=4, colorType=3). Each byte = 2 pixels: high nibble = left pixel, low nibble = right pixel. Values 0-15 are the raw GBA palette indices (0 = transparent). DO NOT mask with 0x0F after unpacking each nibble — they are already 4-bit. Row stride = ceil(width*4/8) + 1 (filter byte). For 128-wide tiles: 64 data bytes + 1 filter byte = 65 bytes/row.

**Why:** Treating it as 8bpp gives all-transparent tiles. The correct approach unpacks nibbles and uses JASC-PAL palette files to map indices → RGB.

## Wild Encounters

`src/data/wild_encounters.json` — map key format is `MAP_ROUTE101` (all caps with MAP_ prefix).
Encounter slot weights: [20,20,10,10,10,10,5,5,4,4,1,1] (12 slots per route).

## Route101 Key Facts

- 20×20 metatile grid
- Player enters from bottom (row 18-19, cols 10-11 = Littleroot Town entrance)
- Grass (behavior 0x02) covers most walkable area
- Secondary tileset: petalburg
- Encounter map key: `MAP_ROUTE101`
