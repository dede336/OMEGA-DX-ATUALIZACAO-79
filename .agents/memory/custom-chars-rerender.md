---
name: Custom characters re-render fix
description: Why custom digimons (eggs, admin-added chars) were invisible — missing React re-render trigger after loadCustomCharacters.
---

## The problem
`loadCustomCharacters()` and `loadCharacterOverrides()` update module-level variables (`_customChars`, `_overrides`) in `extendedCharacters.ts`. They do NOT trigger any React state update. As a result, components that call `getCharacter()` for custom chars never re-render after the data loads — custom chars stay invisible (CharacterCard returns null).

**Why:** `_customChars` is a plain JS module variable. React only re-renders on state/context changes.

## The fix
Added `customCharsRevision: number` state to `GameContext`. After `loadCustomCharacters` and `loadCharacterOverrides` resolve in `loadFromCloud`, call `setCustomCharsRevision(v => v + 1)`. This increments the counter in the context value, causing ALL `useGame()` consumers to re-render and re-call `getCharacter()` — now finding the loaded data.

**How to apply:** Any time a module-level character data update happens outside React state, pair it with a `setCustomCharsRevision` call to propagate the update to the UI.

## Related bug
`digifarm.tsx` picker used `CHARACTERS[item.characterId]` directly, filtering out ALL custom chars (eggs, admin digimons) from the farm picker. Fixed to `getCharacter(item.characterId) ?? CHARACTERS[item.characterId]`.
