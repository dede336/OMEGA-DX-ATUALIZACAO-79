---
name: Huanglongmon multi-sacrifice fusion
description: How the 4 Celestial Beasts → Huanglongmon fusion and Ruin Mode are implemented; critical injection pattern for hardcoded custom evolutions.
---

## The Problem
`loadCustomCharacters()` (extendedCharacters.ts) **clears all `custom_*` keys** from ALTERNATE_EVOLUTIONS before re-registering. Any hardcoded `custom_X` entries in gameData.ts would be deleted on every reload.

## Solution
- `HARDCODED_CUSTOM_ALTERNATE_EVOLUTIONS` constant in gameData.ts holds the fusion entries.
- At the **end** of `loadCustomCharacters`, after the clearing loop, inject them back: `for (const [key, val] of Object.entries(HARDCODED_CUSTOM_ALTERNATE_EVOLUTIONS)) { ALTERNATE_EVOLUTIONS[key] = val; }`
- The type was extended: `requiredSacrificeCharacters?: string[]` added to ALTERNATE_EVOLUTIONS.

## IDs (DB)
- Zhuqiaomon=327, Baihumon=328, Ebonwumon=329, Azulongmon=1560 → Huanglongmon=331 (custom_331)
- HuanglongmonRuinMode=1677 (custom_1677), evolvesFromId=custom_331, requiredLevel=70, requiredItem=taikyoku_feather

## Taikyoku Feather item
- piece_taikyoku_feather: drops 100% from sacrificing any of the 4 beasts, 50% from Huanglongmon.
- 4 pieces craft → taikyoku_feather (in CRAFT_RECIPES).

## GameContext.tsx (evolveDigimon)
Multi-sacrifice: check `requiredSacrificeCharacters` array first; all must exist in collection (excluding the kept one); on evolve remove each in sequence. No sacrifice picker needed — GameContext auto-finds them.

## UI (collection.tsx / banco.tsx)
- collection.tsx: locked row shows all sacrifice names via `getCharacter(cid) ?? CHARACTERS[cid]`.
- Multi-sacrifice click calls `handleEvolve(..., true)` directly without picker.
- banco.tsx: `sacrifices?: string[]` added to ObtainMethod type with comma-joined names.

**Why:** Custom Digimon IDs are only stable after DB is seeded; the hardcoded constant approach avoids DB schema changes and survives the clearing loop.
