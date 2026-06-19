---
name: Expo native font defaultProps bug
description: Why Text.defaultProps.style with a StyleSheet ID silently fails on native but works on web.
---

## The Rule
Never assign `StyleSheet.create({ f: {...} }).f` to `Text.defaultProps.style` or `TextInput.defaultProps.style`.
Use a **plain object** instead: `const fontStyle = { fontFamily: 'Silkscreen_400Regular' };`

**Why:** On React Native (native target), `StyleSheet.create` returns numeric IDs, not plain objects. Assigning a number to `defaultProps.style` does not trigger the same resolution path that the `style` prop uses during render — the font is silently ignored and system font is used. On React Native Web, `StyleSheet.create` returns plain objects so it works fine there, hiding the bug until testing on device.

**How to apply:** Any time you set global font defaults via `Text.defaultProps` or `TextInput.defaultProps`, always use a raw JS object:
```js
// CORRECT — works on web AND native
const _pixelFontStyle = { fontFamily: 'Silkscreen_400Regular' };
if (!(Text as any).defaultProps) (Text as any).defaultProps = {};
(Text as any).defaultProps.style = _pixelFontStyle;

// WRONG — only works on web
const _pixelFontStyle = StyleSheet.create({ f: { fontFamily: 'Silkscreen_400Regular' } }).f;
(Text as any).defaultProps.style = _pixelFontStyle; // assigns a number on native → no-op
```

Also: set `Text.defaultProps` at module level (not inside a render function), alongside `TextInput.defaultProps`, so both are applied before any component mounts. The app returns `null` until `fontsLoaded`, so no Text renders before the font is registered.
