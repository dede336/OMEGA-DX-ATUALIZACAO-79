---
name: Pokemon player sprite layout
description: Exact frame layout of brendan_walk.png and may_walk.png confirmed by project owner.
---

# Player Walk Sprite Layout

File: `public/pokeemerald/sprites/player/brendan_walk.png` (and `may_walk.png`)  
Dimensions: 144×32 px — 9 frames of 16×32 each, all in a single row.

| Frame | Meaning |
|-------|---------|
| 0 | Idle, facing **down** |
| 1 | Idle, facing **up** |
| 2 | Idle, facing **left** (mirror → right) |
| 3 | Walk down — step 1 |
| 4 | Walk down — step 2 |
| 5 | Walk up — step 1 |
| 6 | Walk up — step 2 |
| 7 | Walk left — step 1 (mirror → walk right step 1) |
| 8 | Walk left — step 2 (mirror → walk right step 2) |

## Code mapping (OverworldScene.tsx)

```ts
const DIR_IDLE = { down: 0, up: 1, left: 2, right: 2 };

const PLAYER_ANIM = {
  down:  [3, 0, 4, 0],
  up:    [5, 1, 6, 1],
  left:  [7, 2, 8, 2],
  right: [7, 2, 8, 2], // rendered mirrored via ctx.scale(-1,1)
};
```

Walk cycle alternates: step1 → idle → step2 → idle (4-phase loop).

**Why:** Confirmed directly by project owner. Any custom player sprite must follow this same 9-frame layout to work with the engine.
