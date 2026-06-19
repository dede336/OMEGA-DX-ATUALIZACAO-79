import React, { createContext, useContext, useEffect, useCallback } from "react";
import type { SceneType, PlayerState, GameMap, BagItem } from "../engine/types";

const BASE = import.meta.env.BASE_URL || "/pokemon-game/";
const LS_MAPS = "game_saved_maps";
const LS_PLAYER = "game_saved_player";
const LS_CUSTOM_MAPS = "game_custom_maps";

interface GameContextType {
  scene: SceneType;
  player: PlayerState;
  maps: Record<string, GameMap>;
  metatileAttrs: Record<string, number>;
  dialogQueue: string[];
  dialogCallback: (() => void) | null;
  transition: boolean;
  setScene: (s: SceneType) => void;
  setPlayer: (p: Partial<PlayerState>) => void;
  updateMap: (mapId: string, updated: Partial<GameMap>) => void;
  addMap: (map: GameMap) => void;
  deleteMap: (id: string) => void;
  showDialog: (lines: string[], callback?: () => void) => void;
  dismissDialog: () => void;
  addItem: (item: BagItem) => void;
  triggerTransition: (fn: () => void) => void;
}

const GameContext = createContext<GameContextType | null>(null);

interface GameState {
  scene: SceneType;
  player: PlayerState;
  maps: Record<string, GameMap>;
  metatileAttrs: Record<string, number>;
  dialogQueue: string[];
  dialogCallback: (() => void) | null;
  transition: boolean;
}

const MAP_CONFIGS: Record<string, Omit<GameMap, "cells" | "width" | "height" | "id">> = {
  MAP_LITTLEROOT_TOWN: {
    name: "MAP_LITTLEROOT_TOWN", displayName: "Village of Beginnings",
    npcs: [
      { id: "mom", x: 5, y: 8, sprite: "npcs/nurse.png", direction: "down", dialog: ["Welcome home!", "This is Littleroot Town."], movement: "stand" },
      { id: "birch", x: 14, y: 10, sprite: "npcs/prof_birch.png", direction: "up", dialog: ["I'm Professor Birch!", "Welcome to the world of adventure!"], movement: "wander" },
    ],
    warps: [], connections: [{ direction: "up", map: "MAP_ROUTE101", offset: 0 }],
    encounterMap: "", music: "MUS_LITTLEROOT",
  },
  MAP_ROUTE101: {
    name: "MAP_ROUTE101", displayName: "Route 101",
    npcs: [
      { id: "hiker1", x: 10, y: 8, sprite: "npcs/hiker.png", direction: "right", dialog: ["This is Route 101!"], movement: "wander" },
    ],
    warps: [], connections: [
      { direction: "down", map: "MAP_LITTLEROOT_TOWN", offset: 0 },
      { direction: "up", map: "MAP_OLDALE_TOWN", offset: 0 },
    ], encounterMap: "MAP_ROUTE101", music: "MUS_ROUTE101",
  },
  MAP_OLDALE_TOWN: {
    name: "MAP_OLDALE_TOWN", displayName: "Oldale Town",
    npcs: [
      { id: "guide", x: 12, y: 8, sprite: "npcs/nurse.png", direction: "down", dialog: ["Welcome to Oldale Town!"], movement: "stand" },
    ],
    warps: [], connections: [
      { direction: "down", map: "MAP_ROUTE101", offset: 0 },
      { direction: "right", map: "MAP_ROUTE103", offset: 0 },
      { direction: "left", map: "MAP_ROUTE102", offset: 0 },
    ], encounterMap: "", music: "MUS_OLDALE",
  },
  MAP_ROUTE102: {
    name: "MAP_ROUTE102", displayName: "Route 102",
    npcs: [], warps: [], connections: [{ direction: "right", map: "MAP_OLDALE_TOWN", offset: 0 }],
    encounterMap: "MAP_ROUTE102", music: "MUS_ROUTE102",
  },
  MAP_ROUTE103: {
    name: "MAP_ROUTE103", displayName: "Route 103",
    npcs: [], warps: [], connections: [{ direction: "left", map: "MAP_OLDALE_TOWN", offset: 0 }],
    encounterMap: "MAP_ROUTE103", music: "MUS_ROUTE103",
  },
};

function loadSavedPlayer(): Partial<PlayerState> | null {
  try { return JSON.parse(localStorage.getItem(LS_PLAYER) || "null"); } catch { return null; }
}

function loadSavedMaps(): Record<string, Partial<GameMap>> {
  try { return JSON.parse(localStorage.getItem(LS_MAPS) || "{}"); } catch { return {}; }
}

function loadCustomMaps(): GameMap[] {
  try { return JSON.parse(localStorage.getItem(LS_CUSTOM_MAPS) || "[]"); } catch { return []; }
}

function saveCustomMaps(maps: GameMap[]): boolean {
  try { localStorage.setItem(LS_CUSTOM_MAPS, JSON.stringify(maps)); return true; } catch { return false; }
}

function createInitialState(): GameState {
  const saved = loadSavedPlayer();
  return {
    scene: "overworld",
    player: {
      name: saved?.name ?? "RED",
      gender: saved?.gender ?? "male",
      x: saved?.x ?? 14,
      y: saved?.y ?? 13,
      mapId: saved?.mapId ?? "MAP_LITTLEROOT_TOWN",
      direction: "down",
      bag: [],
      money: saved?.money ?? 3000,
      badges: saved?.badges ?? 0,
      steps: saved?.steps ?? 0,
    },
    maps: {}, metatileAttrs: {}, dialogQueue: [], dialogCallback: null, transition: false,
  };
}

function applyOverride(base: GameMap, ov: Partial<GameMap>): GameMap {
  return {
    ...base,
    ...(ov.displayName ? { displayName: ov.displayName } : {}),
    ...(ov.cells ? { cells: ov.cells } : {}),
    ...(ov.npcs ? { npcs: ov.npcs } : {}),
    ...(ov.warps !== undefined ? { warps: ov.warps } : {}),
    ...(ov.connections !== undefined ? { connections: ov.connections } : {}),
    ...(ov.secondary_tileset !== undefined ? { secondary_tileset: ov.secondary_tileset } : {}),
    ...(ov.music !== undefined ? { music: ov.music } : {}),
    ...(ov.encounterMap !== undefined ? { encounterMap: ov.encounterMap } : {}),
    ...(ov.width ? { width: ov.width } : {}),
    ...(ov.height ? { height: ov.height } : {}),
    ...(ov.propObjects !== undefined ? { propObjects: ov.propObjects } : {}),
  };
}

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<GameState>(createInitialState);

  useEffect(() => {
    async function loadData() {
      try {
        const attrsRes = await fetch(`${BASE}metatile_attrs.json`).then(r => r.json()).catch(() => ({}));
        const savedMapOverrides = loadSavedMaps();
        const customMaps = loadCustomMaps();

        const maps: Record<string, GameMap> = {};

        for (const [mapId, config] of Object.entries(MAP_CONFIGS)) {
          let base: GameMap;
          try {
            const res = await fetch(`${BASE}maps/${mapId}.json`);
            const mapData = await res.json();
            base = { ...mapData, ...config };
          } catch {
            base = {
              ...config,
              id: mapId,
              width: 20, height: 20,
              cells: Array(400).fill({ m: 1, c: 0, b: 0, enc: 0 }),
            } as GameMap;
          }
          if (savedMapOverrides[mapId]) {
            maps[mapId] = applyOverride(base, savedMapOverrides[mapId]);
          } else {
            maps[mapId] = base;
          }
        }

        for (const customMap of customMaps) {
          const ov = savedMapOverrides[customMap.id] || {};
          maps[customMap.id] = applyOverride(customMap, ov);
        }

        // Recover custom maps that were saved to LS_MAPS backup but not to LS_CUSTOM_MAPS
        const builtinIds = new Set(Object.keys(MAP_CONFIGS));
        for (const [ovId, ov] of Object.entries(savedMapOverrides)) {
          if (builtinIds.has(ovId)) continue; // built-in map, already handled
          if (maps[ovId]) continue; // already loaded from LS_CUSTOM_MAPS
          if (!ov.cells || !ov.width || !ov.height) continue; // incomplete backup
          // Reconstruct from override backup
          maps[ovId] = {
            id: ovId, name: ovId,
            displayName: ov.displayName || ovId,
            width: ov.width, height: ov.height,
            cells: ov.cells,
            npcs: ov.npcs || [],
            warps: ov.warps || [],
            connections: ov.connections || [],
            secondary_tileset: ov.secondary_tileset || "petalburg",
            encounterMap: ov.encounterMap || "",
            music: ov.music || "",
          };
        }

        setState(s => {
          // If saved mapId no longer exists in the loaded maps, reset to default
          const validMapId = maps[s.player.mapId] ? s.player.mapId : "MAP_LITTLEROOT_TOWN";
          const player = validMapId !== s.player.mapId
            ? { ...s.player, mapId: validMapId, x: 14, y: 13 }
            : s.player;
          return { ...s, maps, metatileAttrs: attrsRes, player };
        });
      } catch (e) {
        console.error("Failed to load game data:", e);
      }
    }
    loadData();
  }, []);

  const setScene = useCallback((scene: SceneType) => setState(s => ({ ...s, scene })), []);

  const setPlayer = useCallback((p: Partial<PlayerState>) => {
    setState(s => {
      const updated = { ...s.player, ...p };
      try {
        localStorage.setItem(LS_PLAYER, JSON.stringify({
          name: updated.name, gender: updated.gender,
          x: updated.x, y: updated.y, mapId: updated.mapId,
          money: updated.money, badges: updated.badges, steps: updated.steps,
        }));
      } catch {}
      return { ...s, player: updated };
    });
  }, []);

  const updateMap = useCallback((mapId: string, updated: Partial<GameMap>) => {
    setState(s => {
      const newMap = { ...s.maps[mapId], ...updated };
      const newMaps = { ...s.maps, [mapId]: newMap };
      try {
        const fields: Partial<GameMap> = {
          ...(updated.displayName !== undefined ? { displayName: updated.displayName } : {}),
          ...(updated.cells !== undefined ? { cells: updated.cells } : {}),
          ...(updated.npcs !== undefined ? { npcs: updated.npcs } : {}),
          ...(updated.warps !== undefined ? { warps: updated.warps } : {}),
          ...(updated.connections !== undefined ? { connections: updated.connections } : {}),
          ...(updated.secondary_tileset !== undefined ? { secondary_tileset: updated.secondary_tileset } : {}),
          ...(updated.music !== undefined ? { music: updated.music } : {}),
          ...(updated.encounterMap !== undefined ? { encounterMap: updated.encounterMap } : {}),
          ...(updated.width !== undefined ? { width: updated.width } : {}),
          ...(updated.height !== undefined ? { height: updated.height } : {}),
          ...(updated.propObjects !== undefined ? { propObjects: updated.propObjects } : {}),
        };

        // If this is a custom map, update its full state in LS_CUSTOM_MAPS
        // so it survives a reload without needing the override layer
        const existingCustomMaps = loadCustomMaps();
        const isCustom = existingCustomMaps.some(m => m.id === mapId);
        if (isCustom) {
          const updatedCustomMaps = existingCustomMaps.map(m =>
            m.id === mapId ? { ...m, ...fields } : m
          );
          saveCustomMaps(updatedCustomMaps);
        }

        // Always also save override in LS_MAPS (covers built-in maps too)
        const saved = loadSavedMaps();
        saved[mapId] = { ...saved[mapId], ...fields };
        localStorage.setItem(LS_MAPS, JSON.stringify(saved));
      } catch (e) {
        console.warn("Failed to save map:", e);
      }
      return { ...s, maps: newMaps };
    });
  }, []);

  const addMap = useCallback((map: GameMap) => {
    setState(s => {
      const newMaps = { ...s.maps, [map.id]: map };
      // Save to custom map list (map discovery on reload)
      const existing = loadCustomMaps().filter(m => m.id !== map.id);
      const saved1 = saveCustomMaps([...existing, map]);
      // Also save full cells to LS_MAPS override as backup
      try {
        const overrides = loadSavedMaps();
        overrides[map.id] = {
          displayName: map.displayName, width: map.width, height: map.height,
          cells: map.cells, npcs: map.npcs, warps: map.warps,
          connections: map.connections, secondary_tileset: map.secondary_tileset,
          music: map.music, encounterMap: map.encounterMap,
        };
        localStorage.setItem(LS_MAPS, JSON.stringify(overrides));
      } catch (e) {
        if (!saved1) console.error("Failed to persist new map – localStorage may be full:", e);
      }
      return { ...s, maps: newMaps };
    });
  }, []);

  const deleteMap = useCallback((id: string) => {
    setState(s => {
      const newMaps = { ...s.maps };
      delete newMaps[id];
      const customMaps = loadCustomMaps().filter(m => m.id !== id);
      saveCustomMaps(customMaps);
      try {
        const saved = loadSavedMaps();
        delete saved[id];
        localStorage.setItem(LS_MAPS, JSON.stringify(saved));
      } catch {}
      return { ...s, maps: newMaps };
    });
  }, []);

  const showDialog = useCallback((lines: string[], callback?: () => void) =>
    setState(s => ({ ...s, dialogQueue: lines, dialogCallback: callback || null })), []);

  const dismissDialog = useCallback(() => {
    setState(s => {
      const newQueue = s.dialogQueue.slice(1);
      if (newQueue.length === 0 && s.dialogCallback) {
        const cb = s.dialogCallback;
        setTimeout(cb, 50);
        return { ...s, dialogQueue: [], dialogCallback: null };
      }
      return { ...s, dialogQueue: newQueue };
    });
  }, []);

  const addItem = useCallback((item: BagItem) => {
    setState(s => {
      const bag = [...s.player.bag];
      const idx = bag.findIndex(i => i.id === item.id);
      if (idx >= 0) bag[idx] = { ...bag[idx], quantity: bag[idx].quantity + item.quantity };
      else bag.push(item);
      return { ...s, player: { ...s.player, bag } };
    });
  }, []);

  const triggerTransition = useCallback((fn: () => void) => {
    setState(s => ({ ...s, transition: true }));
    setTimeout(() => { fn(); setState(s => ({ ...s, transition: false })); }, 400);
  }, []);

  const ctx: GameContextType = {
    scene: state.scene, player: state.player, maps: state.maps,
    metatileAttrs: state.metatileAttrs, dialogQueue: state.dialogQueue,
    dialogCallback: state.dialogCallback, transition: state.transition,
    setScene, setPlayer, updateMap, addMap, deleteMap,
    showDialog, dismissDialog, addItem, triggerTransition,
  };

  return <GameContext.Provider value={ctx}>{children}</GameContext.Provider>;
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used within GameProvider");
  return ctx;
}
