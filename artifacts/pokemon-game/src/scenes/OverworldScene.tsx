import { useEffect, useRef, useState, useCallback } from "react";
import { useGame } from "../context/GameContext";
import DialogBox from "../components/DialogBox";
import type { Direction, PropObject } from "../engine/types";
import { resolveSpriteUrl } from "../utils/spriteManager";

const BASE = import.meta.env.BASE_URL || "/pokemon-game/";
const TILE_SIZE = 16;
const SCALE = 3;
const VIEWPORT_W = 10;
const VIEWPORT_H = 9;

const IMPASSABLE_BEHAVIORS = new Set([
  0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17,
  0x18, 0x19, 0x1A, 0x1B, 0x1C, 0x1D, 0x1E, 0x1F,
]);

const ATLAS_COLS = 16; // atlases are 256px wide = 16 cols

function getAtlasCoords(id: number): { sx: number; sy: number } {
  const clamped = Math.max(0, id);
  return {
    sx: (clamped % ATLAS_COLS) * TILE_SIZE,
    sy: Math.floor(clamped / ATLAS_COLS) * TILE_SIZE,
  };
}

/** "gTileset_Petalburg" → "petalburg" */
function tilesetNameToAtlas(base: string, name: string | undefined): string {
  if (!name) return "";
  const slug = name.replace(/^gTileset_/i, "").toLowerCase();
  return `${base}pokeemerald/tilesets/atlas_${slug}.png`;
}

function isPassable(collision: number, behavior: number): boolean {
  if (collision > 0) return false;
  if (IMPASSABLE_BEHAVIORS.has(behavior)) return false;
  return true;
}

// Returns the first tile-row (0-indexed) that blocks the player.
// Rows above splitRow = "pass-behind" (canopy). Rows from splitRow down = solid.
function getPropSplitRow(prop: PropObject): number {
  if (prop.src.includes("egg_")) return prop.h;              // ovos: jogador passa atrás, sem colisão
  if (prop.h <= 2) return 0;                                  // 32×32 → fully blocked
  if (prop.src.includes("arvore_1")) return Math.ceil(prop.h * 0.25); // top 25% = canopy
  return Math.ceil(prop.h * 0.5);                            // top 50% = canopy for other tall props
}

// Sprite sheet layout (144×32, 9 frames of 16px each):
// Frame 0 = parado, olhando para baixo
// Frame 1 = parado, olhando para cima
// Frame 2 = parado, olhando para esquerda (espelhado = direita)
// Frame 3 = andando baixo (passo 1)
// Frame 4 = andando baixo (passo 2)
// Frame 5 = andando cima (passo 1)
// Frame 6 = andando cima (passo 2)
// Frame 7 = andando esquerda/direita (passo 1, espelhado para direita)
// Frame 8 = andando esquerda/direita (passo 2, espelhado para direita)

const DIR_IDLE: Record<Direction, number> = {
  down:  0,
  up:    1,
  left:  2,
  right: 2,
};

const PLAYER_ANIM: Record<Direction, number[]> = {
  down:  [3, 0, 4, 0],
  up:    [5, 1, 6, 1],
  left:  [7, 2, 8, 2],
  right: [7, 2, 8, 2],
};

function loadAtlas(customKey: string, defaultUrl: string): Promise<HTMLImageElement> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    const custom = localStorage.getItem(customKey);
    img.src = custom ?? defaultUrl;
  });
}

export default function OverworldScene() {
  const { player, setPlayer, maps, metatileAttrs, setScene, showDialog, dialogQueue } = useGame();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const atlasGeneral = useRef<HTMLImageElement | null>(null);
  const atlasGeneralLoaded = useRef(false);
  const atlasSecondary = useRef<HTMLImageElement | null>(null);
  const atlasSecondaryLoaded = useRef(false);
  const atlasOverlay = useRef<HTMLImageElement | null>(null);
  const currentSecondaryName = useRef<string>("");
  const playerImg = useRef<HTMLImageElement | null>(null);
  const playerImgLoaded = useRef(false);
  const npcImgs = useRef<Record<string, HTMLImageElement>>({});
  const propImgs = useRef<Record<string, HTMLImageElement>>({});
  const playerFrame = useRef(0);
  const animStep = useRef(0);
  const isMovingRef = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const moveTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const drawTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const [mapName, setMapName] = useState("");
  const [mapNameVisible, setMapNameVisible] = useState(false);
  const mapNameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentMap = maps[player.mapId];

  const loadPixilAtlas = useCallback(() => {
    atlasGeneralLoaded.current = false;
    // Usa custom upload de pixil se existir, senão usa o arquivo padrão
    const customPixil = localStorage.getItem("custom_tileset_custom_pixil");
    const src = customPixil || `${BASE}pokeemerald/tilesets/atlas_custom_pixil.png`;
    const img = new Image();
    img.onload  = () => { atlasGeneral.current = img; atlasGeneralLoaded.current = true; };
    img.onerror = () => { atlasGeneralLoaded.current = true; };
    img.src = src;
  }, [BASE]);

  // Load pixil atlas (primary tileset)
  useEffect(() => {
    loadPixilAtlas();
    const overlayImg = new Image();
    overlayImg.onload = () => { atlasOverlay.current = overlayImg; };
    overlayImg.src = `${BASE}pokeemerald/tilesets/atlas_overlay.png`;
  }, [loadPixilAtlas]);

  // Load secondary atlas whenever the current map's secondary_tileset changes
  useEffect(() => {
    const secondaryName = currentMap?.secondary_tileset;
    const url = tilesetNameToAtlas(BASE, secondaryName);
    if (!url || url === currentSecondaryName.current) return;
    currentSecondaryName.current = url;
    atlasSecondaryLoaded.current = false;
    atlasSecondary.current = null;
    if (!secondaryName) return;
    const img = new Image();
    img.onload  = () => { atlasSecondary.current = img; atlasSecondaryLoaded.current = true; };
    img.onerror = () => { atlasSecondaryLoaded.current = true; };
    img.src = url;
  }, [currentMap?.secondary_tileset, BASE]);

  // Listen for storage changes (tileset updated in editor while game is open)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "custom_tileset_primary" || e.key === "custom_tileset_custom_pixil") {
        loadPixilAtlas();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [loadPixilAtlas]);

  useEffect(() => {
    playerImgLoaded.current = false;
    const img = new Image();
    img.onload = () => { playerImg.current = img; playerImgLoaded.current = true; };
    img.src = resolveSpriteUrl(BASE, `player/${player.gender === "male" ? "brendan" : "may"}_walk.png`);
  }, [player.gender]);

  const showMapName = useCallback((name: string) => {
    setMapName(name);
    setMapNameVisible(true);
    if (mapNameTimer.current) clearTimeout(mapNameTimer.current);
    mapNameTimer.current = setTimeout(() => setMapNameVisible(false), 3000);
  }, []);

  const getCellAt = useCallback((x: number, y: number) => {
    if (!currentMap) return null;
    if (x < 0 || y < 0 || x >= currentMap.width || y >= currentMap.height) return null;
    return currentMap.cells[y * currentMap.width + x];
  }, [currentMap]);

  const getBehavior = useCallback((metatileId: number, cellBehavior: number): number => {
    const attr = metatileAttrs[String(metatileId)];
    return attr !== undefined ? attr : cellBehavior;
  }, [metatileAttrs]);

  const setIdle = useCallback(() => {
    isMovingRef.current = false;
    playerFrame.current = DIR_IDLE[player.direction];
    animStep.current = 0;
  }, [player.direction]);

  const tryMove = useCallback((dx: number, dy: number) => {
    if (!currentMap || dialogQueue.length > 0) return;

    const newX = player.x + dx;
    const newY = player.y + dy;
    const dir: Direction = dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : "up";

    setPlayer({ direction: dir });

    const destCell = getCellAt(newX, newY);

    if (!destCell) {
      const conn = currentMap.connections.find(c => {
        if (c.direction === "up"    && dy < 0 && player.y === 0) return true;
        if (c.direction === "down"  && dy > 0 && player.y === currentMap.height - 1) return true;
        if (c.direction === "left"  && dx < 0 && player.x === 0) return true;
        if (c.direction === "right" && dx > 0 && player.x === currentMap.width - 1) return true;
        return false;
      });
      if (conn && maps[conn.map]) {
        const dest = maps[conn.map];
        let nx = player.x, ny = player.y;
        if (conn.direction === "up")    ny = dest.height - 1;
        if (conn.direction === "down")  ny = 0;
        if (conn.direction === "left")  nx = dest.width - 1;
        if (conn.direction === "right") nx = 0;
        setPlayer({ mapId: conn.map, x: nx, y: ny });
        showMapName(dest.displayName);
      }
      return;
    }

    const behavior = getBehavior(destCell.m, destCell.b);
    if (!isPassable(destCell.c, behavior)) return;

    const npc = currentMap.npcs.find(n => n.x === newX && n.y === newY);
    if (npc) {
      showDialog(npc.dialog);
      return;
    }

    if (currentMap.propObjects) {
      for (const prop of currentMap.propObjects) {
        const splitRow = getPropSplitRow(prop);
        const blockY = prop.y + splitRow;
        if (newX >= prop.x && newX < prop.x + prop.w && newY >= blockY && newY < prop.y + prop.h) {
          if (prop.src.includes("barril")) {
            showDialog(["Um ovo prestes a chocar!"]);
          }
          return;
        }
      }
    }

    const warp = currentMap.warps.find(w => w.x === newX && w.y === newY);
    if (warp && maps[warp.destMap]) {
      setPlayer({ mapId: warp.destMap, x: warp.destX, y: warp.destY });
      showMapName(maps[warp.destMap]?.displayName || warp.destMap);
      return;
    }

    setPlayer({ x: newX, y: newY, steps: player.steps + 1 });

    // Walk animation
    isMovingRef.current = true;
    animStep.current = (animStep.current + 1) % PLAYER_ANIM[dir].length;
    playerFrame.current = PLAYER_ANIM[dir][animStep.current];

    // Reset to idle after a short delay if no more movement
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(), 220);
  }, [currentMap, player, maps, getCellAt, getBehavior, dialogQueue, showDialog, showMapName, setPlayer, setIdle]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keysRef.current.add(e.key);
      if (e.key === "Escape") setScene("menu");
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key);
      // When all movement keys are released, go idle quickly
      const k = keysRef.current;
      const anyMove = k.has("ArrowUp") || k.has("w") || k.has("W") ||
        k.has("ArrowDown") || k.has("s") || k.has("S") ||
        k.has("ArrowLeft") || k.has("a") || k.has("A") ||
        k.has("ArrowRight") || k.has("d") || k.has("D");
      if (!anyMove) {
        if (idleTimer.current) clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(() => setIdle(), 100);
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [setScene, setIdle]);

  useEffect(() => {
    if (moveTimer.current) clearInterval(moveTimer.current);
    moveTimer.current = setInterval(() => {
      if (dialogQueue.length > 0) return;
      const k = keysRef.current;
      if      (k.has("ArrowUp")    || k.has("w") || k.has("W")) tryMove(0, -1);
      else if (k.has("ArrowDown")  || k.has("s") || k.has("S")) tryMove(0, 1);
      else if (k.has("ArrowLeft")  || k.has("a") || k.has("A")) tryMove(-1, 0);
      else if (k.has("ArrowRight") || k.has("d") || k.has("D")) tryMove(1, 0);
    }, 160);
    return () => { if (moveTimer.current) clearInterval(moveTimer.current); };
  }, [tryMove, dialogQueue]);

  useEffect(() => {
    if (currentMap) showMapName(currentMap.displayName);
  }, [player.mapId]);

  // When direction changes (face-turn without moving), update idle frame
  useEffect(() => {
    if (!isMovingRef.current) {
      playerFrame.current = DIR_IDLE[player.direction];
    }
  }, [player.direction]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentMap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;

    const W = VIEWPORT_W * TILE_SIZE;
    const H = VIEWPORT_H * TILE_SIZE;

    const camX = Math.max(0, Math.min(player.x - Math.floor(VIEWPORT_W / 2), currentMap.width - VIEWPORT_W));
    const camY = Math.max(0, Math.min(player.y - Math.floor(VIEWPORT_H / 2), currentMap.height - VIEWPORT_H));

    ctx.fillStyle = "#68a840";
    ctx.fillRect(0, 0, W, H);

    const genAtlas = atlasGeneral.current;
    const secAtlas = atlasSecondary.current;

    for (let ty = 0; ty < VIEWPORT_H; ty++) {
      for (let tx = 0; tx < VIEWPORT_W; tx++) {
        const mx = camX + tx;
        const my = camY + ty;
        const cell = getCellAt(mx, my);
        if (!cell) continue;

        const destX = tx * TILE_SIZE;
        const destY = ty * TILE_SIZE;

        // IDs >= 512 come from the secondary tileset; IDs < 512 from the primary
        const isSecondary = cell.m >= 512;
        const tileId = isSecondary ? cell.m - 512 : cell.m;
        const atlas = isSecondary ? secAtlas : genAtlas;
        const { sx, sy } = getAtlasCoords(tileId);

        if (atlas && atlas.naturalWidth > 0) {
          ctx.drawImage(atlas, sx, sy, TILE_SIZE, TILE_SIZE, destX, destY, TILE_SIZE, TILE_SIZE);
        } else if (!isSecondary) {
          // fallback solid color only for primary tiles
          ctx.fillStyle = "#78b840";
          ctx.fillRect(destX, destY, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // Draw overlay tiles right after base tiles — underneath NPCs, props, and player
    const ovAtlas = atlasOverlay.current;
    if (ovAtlas && ovAtlas.naturalWidth) {
      const OV_COLS = 8;
      for (let ty = 0; ty < VIEWPORT_H; ty++) {
        for (let tx = 0; tx < VIEWPORT_W; tx++) {
          const cell = getCellAt(camX + tx, camY + ty);
          if (!cell || !cell.o) continue;
          const idx = cell.o - 1;
          const sx = (idx % OV_COLS) * TILE_SIZE;
          const sy = Math.floor(idx / OV_COLS) * TILE_SIZE;
          ctx.drawImage(ovAtlas, sx, sy, TILE_SIZE, TILE_SIZE, tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    for (const npc of currentMap.npcs) {
      const sx = (npc.x - camX) * TILE_SIZE;
      const sy2 = (npc.y - camY) * TILE_SIZE;
      if (sx < -TILE_SIZE || sx > W || sy2 < -TILE_SIZE || sy2 > H) continue;

      let npcImg = npcImgs.current[npc.sprite];
      if (!npcImg) {
        npcImg = new Image();
        npcImg.src = resolveSpriteUrl(BASE, npc.sprite);
        npcImgs.current[npc.sprite] = npcImg;
      }

      if (npcImg.complete && npcImg.naturalWidth > 0) {
        ctx.drawImage(npcImg, 0, 0, 16, 32, sx, sy2 - TILE_SIZE, TILE_SIZE, TILE_SIZE * 2);
      } else {
        ctx.fillStyle = "#4488cc";
        ctx.fillRect(sx + 3, sy2 + 2, 10, 14);
        ctx.fillStyle = "#f8d8a8";
        ctx.fillRect(sx + 4, sy2, 8, 8);
      }
    }

    // ── Prop bottoms (drawn BEFORE player so player walks in front of trunk) ──
    if (currentMap.propObjects) {
      for (const prop of currentMap.propObjects) {
        const screenX = (prop.x - camX) * TILE_SIZE;
        const screenY = (prop.y - camY) * TILE_SIZE;
        const screenW = prop.w * TILE_SIZE;
        const screenH = prop.h * TILE_SIZE;
        if (screenX + screenW <= 0 || screenX >= VIEWPORT_W * TILE_SIZE) continue;
        if (screenY + screenH <= 0 || screenY >= VIEWPORT_H * TILE_SIZE) continue;
        let img = propImgs.current[prop.src];
        if (!img) { img = new Image(); img.src = prop.src; propImgs.current[prop.src] = img; }
        if (!img.complete || img.naturalWidth === 0) continue;
        const splitRow = getPropSplitRow(prop);
        if (splitRow === 0) {
          // Fully solid — draw entire prop before player
          ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, screenX, screenY, screenW, screenH);
        } else {
          // Draw only the blocking bottom portion before player
          const splitFrac = splitRow / prop.h;
          const splitSrcY = Math.round(splitFrac * img.naturalHeight);
          const splitScrnY = Math.round(splitFrac * screenH);
          ctx.drawImage(img, 0, splitSrcY, img.naturalWidth, img.naturalHeight - splitSrcY,
            screenX, screenY + splitScrnY, screenW, screenH - splitScrnY);
        }
      }
    }

    const px = (player.x - camX) * TILE_SIZE;
    const py = (player.y - camY) * TILE_SIZE;

    if (playerImg.current && playerImgLoaded.current) {
      const PLAYER_FRAME_COUNT = 9;
      const frameW = playerImg.current.width / PLAYER_FRAME_COUNT;
      const frameH = playerImg.current.height;
      const frame = Math.min(playerFrame.current, PLAYER_FRAME_COUNT - 1);
      // Draw at natural frame size, centered on tile, feet aligned to bottom of tile
      const destW = frameW;
      const destH = frameH;
      const destX = px + TILE_SIZE / 2 - destW / 2;
      const destY = py + TILE_SIZE - destH;
      const shouldMirror = player.direction === "right";
      ctx.save();
      if (shouldMirror) {
        ctx.scale(-1, 1);
        ctx.drawImage(
          playerImg.current,
          frame * frameW, 0, frameW, frameH,
          -(destX + destW), destY, destW, destH
        );
      } else {
        ctx.drawImage(
          playerImg.current,
          frame * frameW, 0, frameW, frameH,
          destX, destY, destW, destH
        );
      }
      ctx.restore();
    } else {
      ctx.fillStyle = "#e84820";
      ctx.fillRect(px + 3, py + 2, 10, 14);
      ctx.fillStyle = "#f8d8a8";
      ctx.fillRect(px + 4, py, 8, 8);
    }

    // ── Prop canopy tops (drawn AFTER player — player walks behind the canopy) ──
    if (currentMap.propObjects) {
      for (const prop of currentMap.propObjects) {
        const splitRow = getPropSplitRow(prop);
        if (splitRow === 0) continue; // fully solid props already drawn before player
        const screenX = (prop.x - camX) * TILE_SIZE;
        const screenY = (prop.y - camY) * TILE_SIZE;
        const screenW = prop.w * TILE_SIZE;
        const screenH = prop.h * TILE_SIZE;
        if (screenX + screenW <= 0 || screenX >= VIEWPORT_W * TILE_SIZE) continue;
        if (screenY + screenH <= 0 || screenY >= VIEWPORT_H * TILE_SIZE) continue;
        let img = propImgs.current[prop.src];
        if (!img) { img = new Image(); img.src = prop.src; propImgs.current[prop.src] = img; }
        if (!img.complete || img.naturalWidth === 0) continue;
        // Draw only the canopy (top portion) on top of the player
        const splitFrac = splitRow / prop.h;
        const splitSrcY = Math.round(splitFrac * img.naturalHeight);
        const splitScrnY = Math.round(splitFrac * screenH);
        ctx.drawImage(img, 0, 0, img.naturalWidth, splitSrcY,
          screenX, screenY, screenW, splitScrnY);
      }
    }
  }, [currentMap, player, getCellAt]);

  useEffect(() => {
    if (drawTimer.current) clearInterval(drawTimer.current);
    drawTimer.current = setInterval(draw, 50);
    return () => { if (drawTimer.current) clearInterval(drawTimer.current); };
  }, [draw]);

  if (!currentMap) {
    return (
      <div style={{
        width: "100%", height: "100%", display: "flex",
        alignItems: "center", justifyContent: "center",
        background: "#000", color: "#fff",
        fontFamily: '"Press Start 2P", monospace', fontSize: "10px",
      }}>
        Carregando mapa...
      </div>
    );
  }

  const CANVAS_W = VIEWPORT_W * TILE_SIZE * SCALE;
  const CANVAS_H = VIEWPORT_H * TILE_SIZE * SCALE;

  return (
    <div style={{
      width: "100%", height: "100%", background: "#000",
      display: "flex", alignItems: "center", justifyContent: "center",
      overflow: "hidden",
    }}>
      <div style={{ position: "relative", width: CANVAS_W, height: CANVAS_H }}>
        <canvas
          ref={canvasRef}
          width={VIEWPORT_W * TILE_SIZE}
          height={VIEWPORT_H * TILE_SIZE}
          style={{ width: CANVAS_W, height: CANVAS_H, imageRendering: "pixelated", display: "block" }}
        />

        {mapNameVisible && (
          <div style={{
            position: "absolute", top: 8, left: 8,
            background: "rgba(0,0,0,0.75)", color: "white",
            padding: "6px 12px", fontFamily: '"Press Start 2P", monospace',
            fontSize: "9px", border: "2px solid white",
          }}>
            {mapName}
          </div>
        )}

        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "rgba(0,0,0,0.65)", padding: "4px 8px",
          display: "flex", justifyContent: "space-between",
          fontFamily: '"Press Start 2P", monospace', fontSize: "7px", color: "white",
        }}>
          <span>♦{player.money}</span>
          <span style={{ color: "#aaa" }}>{player.steps} passos</span>
          <span style={{ color: "#aaa" }}>ESC=Menu</span>
        </div>

        {dialogQueue.length > 0 && <DialogBox />}
        <DPad onMove={tryMove} />
      </div>
    </div>
  );
}

function DPad({ onMove }: { onMove: (dx: number, dy: number) => void }) {
  const btn = (label: string, dx: number, dy: number) => (
    <button
      key={label}
      onPointerDown={e => { e.preventDefault(); onMove(dx, dy); }}
      style={{
        fontFamily: '"Press Start 2P", monospace', fontSize: "11px",
        width: 34, height: 34,
        background: "rgba(10,10,30,0.65)", color: "white",
        border: "2px solid rgba(255,255,255,0.35)", borderRadius: 4,
        cursor: "pointer", touchAction: "none", userSelect: "none",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
    >{label}</button>
  );

  return (
    <div style={{
      position: "absolute", bottom: 32, right: 8,
      display: "grid",
      gridTemplateColumns: "34px 34px 34px",
      gridTemplateRows: "34px 34px 34px",
      gap: 2,
    }}>
      <div />
      {btn("▲", 0, -1)}
      <div />
      {btn("◄", -1, 0)}
      <div style={{ background: "rgba(10,10,30,0.4)", border: "2px solid rgba(255,255,255,0.15)", borderRadius: 4 }} />
      {btn("►", 1, 0)}
      <div />
      {btn("▼", 0, 1)}
      <div />
    </div>
  );
}
