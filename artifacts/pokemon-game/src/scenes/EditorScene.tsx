import React, { useState, useRef, useEffect, useCallback } from "react";
import { useGame } from "../context/GameContext";
import type { GameMap, NPC, Direction, WarpEvent, MapConnection, MapCell, PropObject } from "../engine/types";
import { getCustomSpriteUrl, setCustomSprite, clearCustomSprite, hasCustomSprite, exportSpriteAsBlob, resolveSpriteUrl } from "../utils/spriteManager";

const BASE = import.meta.env.BASE_URL || "/pokemon-game/";
const TILE = 16;
const MAP_SCALE = 2;
const PAL_SCALE = 3;
const PRIMARY_COLS = 16; // atlas_custom_pixil.png: 256px wide = 16 cols
const PAL_PRIMARY_COLS = 8;  // 8 cols na paleta → tiles de 32px cada (confortável p/ clicar)
const SECONDARY_COLS = 16;
const PAL_SECONDARY_COLS = 4;

const NPC_SPRITES = [
  "npcs/boy_1.png","npcs/boy_2.png","npcs/boy_3.png",
  "npcs/fat_man.png","npcs/fisherman.png","npcs/girl_1.png",
  "npcs/girl_2.png","npcs/girl_3.png","npcs/hiker.png",
  "npcs/nurse.png","npcs/prof_birch.png",
];

const PLAYER_SPRITES = [
  { key: "male", label: "Brendan", file: "brendan_walk.png" },
  { key: "female", label: "May", file: "may_walk.png" },
];

const SECONDARY_ATLASES = [
  "petalburg","cave","mauville","lavaridge","dewford","fortree",
  "rustboro","slateport","fallarbor","lilycove","mossdeep",
  "sootopolis","ever_grande","brendans_mays_house","pokemon_center","shop","lab",
  "custom_pixil",
];

const DIRECTIONS: Direction[] = ["up","down","left","right"];
const DIR_ARROWS: Record<string, string> = { up:"↑", down:"↓", left:"←", right:"→" };

function tilesetToName(s: string) {
  return s.replace("gTileset_", "")
    .replace(/([A-Z])/g, (c, _p, i) => (i === 0 ? c.toLowerCase() : "_" + c.toLowerCase()));
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = src;
  });
}

function floodFill(
  cells: MapCell[], width: number, height: number,
  startX: number, startY: number, targetTile: number, newTile: number
): MapCell[] {
  if (targetTile === newTile) return cells;
  const newCells = [...cells];
  const queue: [number, number][] = [[startX, startY]];
  const visited = new Set<number>();
  while (queue.length > 0) {
    const item = queue.shift()!;
    const cx = item[0], cy = item[1];
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
    const idx = cy * width + cx;
    if (visited.has(idx)) continue;
    if (newCells[idx].m !== targetTile) continue;
    visited.add(idx);
    newCells[idx] = { ...newCells[idx], m: newTile };
    queue.push([cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]);
  }
  return newCells;
}

function resizeMap(map: GameMap, newWidth: number, newHeight: number): GameMap {
  const newCells: MapCell[] = [];
  for (let y = 0; y < newHeight; y++) {
    for (let x = 0; x < newWidth; x++) {
      if (x < map.width && y < map.height) {
        newCells.push({ ...map.cells[y * map.width + x] });
      } else {
        newCells.push({ m: 1, c: 0, b: 0, enc: 0 });
      }
    }
  }
  return { ...map, width: newWidth, height: newHeight, cells: newCells };
}

type EditMode = "tiles" | "npcs" | "collision" | "warps" | "connections" | "props" | "overlay" | "propobjs";
type TileTool = "brush" | "fill" | "eyedropper";
type EditorTab = "map" | "character";

const BASE_PROPS: { src: string; label: string; variants: { w: number; h: number; label: string }[] }[] = [
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/arbusto.png`,
    label: "Arbusto",
    variants: [
      { w: 2, h: 2, label: "32×32" },
      { w: 4, h: 4, label: "64×64" },
    ],
  },
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/arvore_2.png`,
    label: "Árvore 2 (pinheiro)",
    variants: [
      { w: 3, h: 6, label: "48×96" },
    ],
  },
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/arvore_1.png`,
    label: "Árvore 1 (folhosa)",
    variants: [
      { w: 4, h: 4, label: "64×64" },
      { w: 6, h: 6, label: "96×96" },
      { w: 8, h: 8, label: "128×128" },
    ],
  },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_fire.png`,      label: "Ovo Fogo",      variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_water.png`,     label: "Ovo Água",      variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_wind.png`,      label: "Ovo Vento",     variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_earth.png`,     label: "Ovo Terra",     variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_plant.png`,     label: "Ovo Planta",    variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_ice.png`,       label: "Ovo Gelo",      variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_lightning.png`, label: "Ovo Relâmpago", variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_light.png`,     label: "Ovo Luz",       variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_dark.png`,      label: "Ovo Trevas",    variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_metal.png`,     label: "Ovo Metal",     variants: [{ w: 2, h: 2, label: "32×32" }] },
  { src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/egg_null.png`,      label: "Ovo Nulo",      variants: [{ w: 2, h: 2, label: "32×32" }] },
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/barril.png`,
    label: "Barril",
    variants: [
      { w: 2, h: 4, label: "32×64" },
    ],
  },
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/pc.png`,
    label: "PC / Máquina",
    variants: [
      { w: 2, h: 4, label: "32×64" },
    ],
  },
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/grama_overlay.png`,
    label: "Grama (overlay)",
    variants: [
      { w: 2, h: 2, label: "32×32" },
      { w: 4, h: 4, label: "64×64" },
    ],
  },
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/torre.png`,
    label: "Torre",
    variants: [
      { w: 2, h: 4, label: "32×64" },
    ],
  },
  {
    src: `${import.meta.env.BASE_URL || "/pokemon-game/"}props/caixa.png`,
    label: "Caixa",
    variants: [
      { w: 2, h: 2, label: "32×32" },
      { w: 4, h: 4, label: "64×64" },
    ],
  },
];

// ─── Tile Palette ────────────────────────────────────────────────────────────
export type PalBrush = { x: number; y: number; w: number; h: number };
export type Brush = { w: number; h: number; ids: number[] };

const MAX_CANVAS_H = 8192; // browser canvas height limit safety

function TilePalette({
  atlasImg, atlasCols, cols, count, brushRect, baseOffset, onSelectBrush,
}: {
  atlasImg: HTMLImageElement | null;
  atlasCols: number;
  cols: number;
  count: number;
  brushRect: PalBrush;
  baseOffset: number;
  onSelectBrush: (r: PalBrush) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [dragStart, setDragStart] = useState<{tx:number;ty:number}|null>(null);
  const [dragCur,   setDragCur]   = useState<{tx:number;ty:number}|null>(null);

  const rows    = Math.ceil(count / cols);
  const W       = cols * TILE * PAL_SCALE;
  const totalH  = rows * TILE * PAL_SCALE;
  const canvasH = Math.min(totalH, MAX_CANVAS_H);
  const TS      = TILE * PAL_SCALE;

  const firstVisRow = Math.floor(scrollTop / TS);
  const visRows     = Math.ceil(canvasH / TS) + 1;

  const getRect = (s:{tx:number;ty:number}, c:{tx:number;ty:number}): PalBrush => ({
    x: Math.min(s.tx,c.tx), y: Math.min(s.ty,c.ty),
    w: Math.abs(c.tx-s.tx)+1, h: Math.abs(c.ty-s.ty)+1,
  });

  const tileFromMouse = (clientX: number, clientY: number) => {
    const ctr = containerRef.current;
    const cnv = canvasRef.current;
    if (!ctr || !cnv) return { tx:0, ty:0 };
    const rect = cnv.getBoundingClientRect();
    // X: canvas is scaled via CSS width:"100%" → use display width
    const displayTileSizeX = rect.width / cols;
    // Y: CSS height is NOT scaled (only width:100% is set) → use TS (canvas pixel tile size)
    const mx = (clientX - rect.left);
    const my = (clientY - rect.top) + ctr.scrollTop;
    return {
      tx: Math.max(0, Math.min(cols - 1, Math.floor(mx / displayTileSizeX))),
      ty: Math.max(0, Math.min(rows - 1, Math.floor(my / TS))),
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlasImg || !atlasImg.naturalWidth) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, canvasH);

    const iStart = firstVisRow * cols;
    const iEnd   = Math.min(count, (firstVisRow + visRows) * cols);
    for (let i = iStart; i < iEnd; i++) {
      const sx = (i % atlasCols) * TILE;
      const sy = Math.floor(i / atlasCols) * TILE;
      const dx = (i % cols) * TS;
      const dy = (Math.floor(i / cols) - firstVisRow) * TS;
      ctx.drawImage(atlasImg, sx, sy, TILE, TILE, dx, dy, TS, TS);
    }

    // Grid lines (only over visible area)
    ctx.strokeStyle = "rgba(0,0,0,0.3)"; ctx.lineWidth = 0.5;
    for (let i = iStart; i < iEnd; i++) {
      ctx.strokeRect((i%cols)*TS, (Math.floor(i/cols)-firstVisRow)*TS, TS, TS);
    }

    // Selection rect
    const live = (dragStart && dragCur) ? getRect(dragStart, dragCur) : (brushRect ?? {x:0,y:0,w:1,h:1});
    const selY = (live.y - firstVisRow) * TS;
    if (selY + live.h * TS > 0 && selY < canvasH) {
      ctx.strokeStyle = "#ffff00"; ctx.lineWidth = 2;
      ctx.strokeRect(live.x*TS+1, selY+1, live.w*TS-2, live.h*TS-2);
    }
  }, [atlasImg, brushRect, dragStart, dragCur, count, cols, atlasCols, W, canvasH, firstVisRow, visRows]);

  return (
    <div ref={containerRef}
      style={{ overflowY:"auto", height:"100%", position:"relative" }}
      onScroll={e => setScrollTop(e.currentTarget.scrollTop)}
    >
      {/* Full-height spacer so scrollbar matches total content */}
      <div style={{ height: totalH, position:"relative" }}>
        <canvas ref={canvasRef} width={W} height={canvasH}
          style={{ position:"sticky", top:0, width:"100%", imageRendering:"pixelated", cursor:"crosshair", display:"block" }}
          onMouseDown={e => { const t = tileFromMouse(e.clientX, e.clientY); setDragStart(t); setDragCur(t); }}
          onMouseMove={e => { if (dragStart) setDragCur(tileFromMouse(e.clientX, e.clientY)); }}
          onMouseUp={e => {
            const t = tileFromMouse(e.clientX, e.clientY);
            onSelectBrush(getRect(dragStart ?? t, t));
            setDragStart(null); setDragCur(null);
          }}
          onMouseLeave={() => { setDragStart(null); setDragCur(null); }}
        />
      </div>
    </div>
  );
}

// ─── Map Canvas ──────────────────────────────────────────────────────────────
function MapCanvas({
  editingMap, atlasGeneral, atlasSecondary, atlasOverlay, mode, tool, brushW, brushH, onPaint, propPlacingVariant,
}: {
  editingMap: GameMap;
  atlasGeneral: HTMLImageElement | null;
  atlasSecondary: HTMLImageElement | null;
  atlasOverlay: HTMLImageElement | null;
  mode: EditMode;
  tool: TileTool;
  brushW: number;
  brushH: number;
  onPaint: (x: number, y: number) => void;
  propPlacingVariant?: { src: string; w: number; h: number } | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hovered, setHovered] = useState<{x:number;y:number}|null>(null);
  const isDown = useRef(false);
  const propImgsCache = useRef<Record<string, HTMLImageElement>>({});
  const W = editingMap.width * TILE * MAP_SCALE;
  const H = editingMap.height * TILE * MAP_SCALE;

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#68a840";
    ctx.fillRect(0, 0, W, H);

    for (let ty = 0; ty < editingMap.height; ty++) {
      for (let tx = 0; tx < editingMap.width; tx++) {
        const cell = editingMap.cells[ty * editingMap.width + tx];
        if (!cell) continue;
        const mid = cell.m;
        const dx = tx * TILE * MAP_SCALE, dy = ty * TILE * MAP_SCALE;
        if (atlasGeneral?.naturalWidth) {
          const normalId = Math.min(mid >= 512 ? mid - 512 : mid, 511);
          const sc = normalId % PRIMARY_COLS, sr = Math.floor(normalId / PRIMARY_COLS);
          ctx.drawImage(atlasGeneral, sc*TILE, sr*TILE, TILE, TILE, dx, dy, TILE*MAP_SCALE, TILE*MAP_SCALE);
        } else {
          ctx.fillStyle = "#48a848";
          ctx.fillRect(dx, dy, TILE*MAP_SCALE, TILE*MAP_SCALE);
        }
        if (mode === "collision" && cell.c > 0) {
          ctx.fillStyle = "rgba(220,40,40,0.45)";
          ctx.fillRect(dx, dy, TILE*MAP_SCALE, TILE*MAP_SCALE);
        }
      }
    }

    // Overlay tiles
    const OV_COLS = 8;
    if (atlasOverlay?.naturalWidth) {
      for (let ty = 0; ty < editingMap.height; ty++) {
        for (let tx = 0; tx < editingMap.width; tx++) {
          const cell = editingMap.cells[ty * editingMap.width + tx];
          if (!cell?.o) continue;
          const idx = cell.o - 1;
          const sc = idx % OV_COLS, sr = Math.floor(idx / OV_COLS);
          const dx = tx * TILE * MAP_SCALE, dy = ty * TILE * MAP_SCALE;
          ctx.drawImage(atlasOverlay, sc*TILE, sr*TILE, TILE, TILE, dx, dy, TILE*MAP_SCALE, TILE*MAP_SCALE);
        }
      }
    }

    // NPC markers
    for (const npc of editingMap.npcs) {
      const dx = npc.x*TILE*MAP_SCALE, dy = npc.y*TILE*MAP_SCALE;
      ctx.fillStyle = "rgba(40,120,220,0.75)";
      ctx.fillRect(dx+2, dy+2, TILE*MAP_SCALE-4, TILE*MAP_SCALE-4);
      ctx.fillStyle = "white"; ctx.font = `${TILE*MAP_SCALE-6}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("N", dx+TILE*MAP_SCALE/2, dy+TILE*MAP_SCALE-4);
    }

    // Warp markers
    for (const warp of editingMap.warps) {
      const dx = warp.x*TILE*MAP_SCALE, dy = warp.y*TILE*MAP_SCALE;
      ctx.fillStyle = "rgba(255,165,0,0.75)";
      ctx.fillRect(dx+2, dy+2, TILE*MAP_SCALE-4, TILE*MAP_SCALE-4);
      ctx.fillStyle = "white"; ctx.font = `${TILE*MAP_SCALE-6}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("W", dx+TILE*MAP_SCALE/2, dy+TILE*MAP_SCALE-4);
    }

    // Connection edge highlights
    if (mode === "connections") {
      for (const conn of editingMap.connections) {
        ctx.fillStyle = "rgba(180,40,240,0.35)";
        if (conn.direction === "up") ctx.fillRect(0, 0, W, TILE*MAP_SCALE);
        if (conn.direction === "down") ctx.fillRect(0, H-TILE*MAP_SCALE, W, TILE*MAP_SCALE);
        if (conn.direction === "left") ctx.fillRect(0, 0, TILE*MAP_SCALE, H);
        if (conn.direction === "right") ctx.fillRect(W-TILE*MAP_SCALE, 0, TILE*MAP_SCALE, H);
      }
    }

    // Grid — use single path for performance (avoids thousands of strokeRect calls)
    ctx.strokeStyle = "rgba(0,0,0,0.12)"; ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let ty = 0; ty <= editingMap.height; ty++) {
      ctx.moveTo(0, ty*TILE*MAP_SCALE); ctx.lineTo(W, ty*TILE*MAP_SCALE);
    }
    for (let tx = 0; tx <= editingMap.width; tx++) {
      ctx.moveTo(tx*TILE*MAP_SCALE, 0); ctx.lineTo(tx*TILE*MAP_SCALE, H);
    }
    ctx.stroke();

    // Prop objects overlay — draw images + orange border
    if (editingMap.propObjects && editingMap.propObjects.length > 0) {
      for (const prop of editingMap.propObjects) {
        const px = prop.x * TILE * MAP_SCALE;
        const py = prop.y * TILE * MAP_SCALE;
        const pw = prop.w * TILE * MAP_SCALE;
        const ph = prop.h * TILE * MAP_SCALE;

        // Load and draw image
        let img = propImgsCache.current[prop.src];
        if (!img) {
          img = new Image();
          img.onload = () => draw();
          img.src = prop.src;
          propImgsCache.current[prop.src] = img;
        }
        if (img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, px, py, pw, ph);
        } else {
          ctx.fillStyle = "rgba(100,180,80,0.4)";
          ctx.fillRect(px, py, pw, ph);
        }

        // Orange border outline
        ctx.strokeStyle = "#ff8800";
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
      }
    }

    // Hover
    if (hovered) {
      const colors: Record<EditMode, string> = {
        tiles: tool === "fill" ? "#00eeff" : tool === "eyedropper" ? "#ff88ff" : "#ffff00",
        collision: "#ff4444", npcs: "#4488ff", warps: "#ffa500",
        connections: "#cc44ff", props: "#888888", overlay: "#ff88ff",
        propobjs: "#ff8800",
      };
      ctx.strokeStyle = colors[mode] || "#ffff00";
      ctx.lineWidth = 2;
      const hw = mode === "propobjs" && propPlacingVariant ? propPlacingVariant.w : (mode === "tiles" && tool === "brush") ? brushW : 1;
      const hh = mode === "propobjs" && propPlacingVariant ? propPlacingVariant.h : (mode === "tiles" && tool === "brush") ? brushH : 1;
      ctx.strokeRect(hovered.x*TILE*MAP_SCALE+1, hovered.y*TILE*MAP_SCALE+1, TILE*MAP_SCALE*hw-2, TILE*MAP_SCALE*hh-2);
    }
  }, [editingMap, atlasGeneral, atlasSecondary, atlasOverlay, mode, tool, brushW, brushH, hovered, W, H, propPlacingVariant]);

  useEffect(() => { draw(); }, [draw]);

  const getCellFromEvent = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (W / rect.width);
    const my = (e.clientY - rect.top) * (H / rect.height);
    return { x: Math.floor(mx/(TILE*MAP_SCALE)), y: Math.floor(my/(TILE*MAP_SCALE)) };
  };

  const cursor =
    tool === "fill" ? "cell" :
    tool === "eyedropper" ? "crosshair" :
    mode === "collision" ? "pointer" :
    mode === "npcs" ? "pointer" :
    mode === "warps" ? "pointer" :
    "crosshair";

  return (
    <canvas ref={canvasRef} width={W} height={H}
      style={{ imageRendering:"pixelated", cursor, display:"block", maxWidth:"100%" }}
      onMouseMove={e => {
        const c = getCellFromEvent(e);
        setHovered(c);
        if (isDown.current && mode !== "propobjs") onPaint(c.x, c.y);
      }}
      onMouseDown={e => { isDown.current = true; onPaint(getCellFromEvent(e).x, getCellFromEvent(e).y); }}
      onMouseUp={() => { isDown.current = false; }}
      onMouseLeave={() => { setHovered(null); isDown.current = false; }}
    />
  );
}

// ─── Prop Objects Panel ───────────────────────────────────────────────────────
function PropObjectsPanel({
  editingMap,
  onUpdateProps,
  onSelectVariant,
  selectedVariant,
}: {
  editingMap: GameMap;
  onUpdateProps: (props: PropObject[]) => void;
  onSelectVariant: (v: { src: string; w: number; h: number } | null) => void;
  selectedVariant: { src: string; w: number; h: number } | null;
}) {
  const props = editingMap.propObjects || [];

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%", overflow:"hidden" }}>
      <div style={{ padding:"8px 10px", borderBottom:"1px solid #333", flexShrink:0 }}>
        <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#ff8800", marginBottom:6 }}>
          🌳 PROPS DECORATIVOS
        </div>
        <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#888", lineHeight:"1.8" }}>
          Selecione e clique no mapa.<br/>Bloqueados por padrão.
        </div>
      </div>

      <div style={{ flex:1, overflow:"auto", padding:"8px 10px" }}>
        {/* Palette of available props */}
        {BASE_PROPS.map(bp => {
          const isAnySelected = bp.variants.some(v => selectedVariant?.src === bp.src && selectedVariant?.w === v.w && selectedVariant?.h === v.h);
          return (
            <div key={bp.src} style={{ marginBottom:10, background: isAnySelected ? "#1a1200" : "#181818", border:`1px solid ${isAnySelected ? "#ff8800" : "#2a2a2a"}`, borderRadius:4, padding:"6px 8px" }}>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6 }}>
                <img
                  src={bp.src}
                  alt={bp.label}
                  style={{ width:32, height:"auto", maxHeight:48, imageRendering:"pixelated", background:"#111", border:"1px solid #333", flexShrink:0 }}
                />
                <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#ddd", lineHeight:1.6 }}>
                  {bp.label}
                </div>
              </div>
              <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                {bp.variants.map(v => {
                  const isSelected = selectedVariant?.src === bp.src && selectedVariant?.w === v.w && selectedVariant?.h === v.h;
                  return (
                    <button
                      key={v.label}
                      onClick={() => onSelectVariant(isSelected ? null : { src: bp.src, w: v.w, h: v.h })}
                      style={{
                        ...btnBase,
                        fontSize:6, padding:"4px 7px",
                        background: isSelected ? "#885500" : "#2a2a2a",
                        border: `1px solid ${isSelected ? "#ff8800" : "#555"}`,
                      }}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {selectedVariant && (
          <div style={{ marginTop:4, fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#ff8800" }}>
            ✏ Clique no mapa para colocar
          </div>
        )}

        {/* Placed props list */}
        {props.length > 0 && (
          <div style={{ marginTop:12, borderTop:"1px solid #333", paddingTop:8 }}>
            <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#aaa", marginBottom:6 }}>
              COLOCADOS ({props.length})
            </div>
            {props.map(p => {
              const label = BASE_PROPS.find(bp => bp.src === p.src)?.label || p.src.split("/").pop() || "prop";
              return (
                <div key={p.id} style={{ display:"flex", alignItems:"center", gap:6, marginBottom:4 }}>
                  <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:5, color:"#bbb", flex:1 }}>
                    {label} ({p.x},{p.y}) {p.w}×{p.h}t
                  </div>
                  <button
                    onClick={() => {
                      const updated = props.filter(x => x.id !== p.id);
                      onUpdateProps(updated);
                    }}
                    style={{ ...btnRed, fontSize:5, padding:"2px 5px" }}
                  >✕</button>
                </div>
              );
            })}
            <button
              onClick={() => onUpdateProps([])}
              style={{ ...btnRed, fontSize:5, padding:"3px 7px", marginTop:4 }}
            >🗑 LIMPAR TUDO</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── NPC Panel ────────────────────────────────────────────────────────────────
function NpcPanel({
  editingMap, onUpdateNpcs,
}: {
  editingMap: GameMap;
  onUpdateNpcs: (npcs: NPC[]) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<NPC>>({});
  const [addMode, setAddMode] = useState(false);

  const npc = editingId ? editingMap.npcs.find(n => n.id === editingId) : undefined;

  const startEdit = (n: NPC) => {
    setEditingId(n.id);
    setForm({ ...n });
    setAddMode(false);
  };

  const startAdd = () => {
    const newId = `npc_${Date.now()}`;
    setEditingId(newId);
    setForm({ id: newId, x: 0, y: 0, sprite: "npcs/nurse.png", direction: "down", dialog: ["Olá!"], movement: "stand" });
    setAddMode(true);
  };

  const handleSave = () => {
    if (!form.id) return;
    const newNpc: NPC = {
      id: form.id,
      x: Number(form.x) || 0, y: Number(form.y) || 0,
      sprite: form.sprite || "npcs/nurse.png",
      direction: (form.direction || "down") as Direction,
      dialog: form.dialog || ["Olá!"],
      movement: (form.movement as any) || "stand",
    };
    const others = editingMap.npcs.filter(n => n.id !== form.id);
    onUpdateNpcs([...others, newNpc]);
    setEditingId(null);
    setAddMode(false);
  };

  const handleDelete = (id: string) => {
    onUpdateNpcs(editingMap.npcs.filter(n => n.id !== id));
    if (editingId === id) { setEditingId(null); setAddMode(false); }
  };

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%", overflow:"hidden" }}>
      <div style={{ padding:"8px 10px", borderBottom:"1px solid #333", flexShrink:0, display:"flex", gap:6, alignItems:"center" }}>
        <span style={{ ...lbl, color:"#fff" }}>NPCs ({editingMap.npcs.length})</span>
        <button onClick={startAdd} style={{ ...btnGreen, fontSize:6, padding:"3px 7px", marginLeft:"auto" }}>+ NOVO</button>
      </div>
      <div style={{ flex:1, overflow:"auto" }}>
        {editingMap.npcs.length === 0 && (
          <div style={{ padding:12, color:"#555", fontFamily:'"Press Start 2P", monospace', fontSize:7, textAlign:"center" }}>
            Nenhum NPC.<br/>Clique em + NOVO para adicionar.
          </div>
        )}
        {editingMap.npcs.map(n => (
          <div key={n.id}
            style={{ padding:"6px 10px", borderBottom:"1px solid #222", background: editingId===n.id ? "#1a2a3a" : "transparent",
              display:"flex", alignItems:"center", gap:6 }}>
            <img src={`${BASE}pokeemerald/sprites/${n.sprite}`}
              style={{ imageRendering:"pixelated", width:16, height:32, flexShrink:0 }} alt="" />
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#fff", marginBottom:2 }}>
                {n.sprite.replace("npcs/","").replace(".png","")}
              </div>
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:5, color:"#888" }}>
                ({n.x},{n.y}) {DIR_ARROWS[n.direction]} {n.movement}
              </div>
            </div>
            <button onClick={() => startEdit(n)} style={{ ...btnBase, fontSize:5, padding:"2px 5px" }}>✏</button>
            <button onClick={() => handleDelete(n.id)} style={{ ...btnRed, fontSize:5, padding:"2px 5px" }}>✕</button>
          </div>
        ))}

        {(editingId || addMode) && (
          <div style={{ padding:10, borderTop:"2px solid #333", background:"#0e1a2a" }}>
            <div style={{ ...lbl, color:"#fff", marginBottom:8 }}>{addMode ? "NOVO NPC" : "EDITAR NPC"}</div>
            <label style={lbl}>Sprite:</label>
            <div style={{ display:"flex", gap:4, marginBottom:6, marginTop:2, flexWrap:"wrap" }}>
              {NPC_SPRITES.map(s => (
                <div key={s} onClick={() => setForm(f => ({...f, sprite: s}))}
                  style={{ cursor:"pointer", padding:2, border: form.sprite===s ? "2px solid #ffff00" : "2px solid transparent",
                    background:"#111" }}>
                  <img src={`${BASE}pokeemerald/sprites/${s}`}
                    style={{ imageRendering:"pixelated", width:16, height:32, display:"block" }} alt={s} />
                </div>
              ))}
            </div>
            <label style={lbl}>Pos X:</label>
            <input type="number" value={form.x ?? 0} min={0} max={editingMap.width-1}
              onChange={e => setForm(f=>({...f, x: parseInt(e.target.value)||0}))} style={{...inp, marginBottom:4}} />
            <label style={lbl}>Pos Y:</label>
            <input type="number" value={form.y ?? 0} min={0} max={editingMap.height-1}
              onChange={e => setForm(f=>({...f, y: parseInt(e.target.value)||0}))} style={{...inp, marginBottom:4}} />
            <label style={lbl}>Direção:</label>
            <select value={form.direction||"down"} onChange={e => setForm(f=>({...f, direction:e.target.value as Direction}))} style={{...sel, marginBottom:4}}>
              {DIRECTIONS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <label style={lbl}>Movimento:</label>
            <select value={form.movement||"stand"} onChange={e => setForm(f=>({...f, movement:e.target.value as any}))} style={{...sel, marginBottom:4}}>
              <option value="stand">Parado</option>
              <option value="wander">Andar aleatório</option>
            </select>
            <label style={lbl}>Diálogo (uma linha por entrada):</label>
            <textarea value={(form.dialog||[]).join("\n")}
              onChange={e => setForm(f=>({...f, dialog:e.target.value.split("\n")}))}
              rows={3} style={{...sel, resize:"vertical", marginBottom:6}} />
            <div style={{ display:"flex", gap:6 }}>
              <button onClick={handleSave} style={btnGreen}>💾 SALVAR</button>
              <button onClick={() => { setEditingId(null); setAddMode(false); }} style={btnBase}>CANCELAR</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Warps Panel ──────────────────────────────────────────────────────────────
function WarpsPanel({
  editingMap, allMapIds, onUpdateWarps, onPickCell,
}: {
  editingMap: GameMap;
  allMapIds: string[];
  onUpdateWarps: (warps: WarpEvent[]) => void;
  onPickCell: (cb: (x:number,y:number)=>void) => void;
}) {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [form, setForm] = useState<Partial<WarpEvent>>({});

  const startEdit = (idx: number) => {
    setEditingIdx(idx);
    setForm({ ...editingMap.warps[idx] });
  };

  const startAdd = () => {
    onPickCell((x, y) => {
      setEditingIdx(-1);
      setForm({ x, y, destMap: allMapIds[0] || "", destX: 0, destY: 0 });
    });
  };

  const handleSave = () => {
    const w: WarpEvent = {
      x: Number(form.x)||0, y: Number(form.y)||0,
      destMap: form.destMap || "", destX: Number(form.destX)||0, destY: Number(form.destY)||0,
    };
    if (editingIdx === -1) {
      onUpdateWarps([...editingMap.warps, w]);
    } else if (editingIdx !== null) {
      const newWarps = [...editingMap.warps];
      newWarps[editingIdx] = w;
      onUpdateWarps(newWarps);
    }
    setEditingIdx(null);
  };

  const handleDelete = (idx: number) => {
    onUpdateWarps(editingMap.warps.filter((_, i) => i !== idx));
    if (editingIdx === idx) setEditingIdx(null);
  };

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%", overflow:"hidden" }}>
      <div style={{ padding:"8px 10px", borderBottom:"1px solid #333", flexShrink:0, display:"flex", gap:6, alignItems:"center" }}>
        <span style={{ ...lbl, color:"#fff" }}>Warps ({editingMap.warps.length})</span>
        <button onClick={startAdd} style={{ ...btnGreen, fontSize:6, padding:"3px 7px", marginLeft:"auto" }}>+ NOVO</button>
      </div>
      <div style={{ flex:1, overflow:"auto" }}>
        <div style={{ padding:"6px 10px", fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#888" }}>
          Clique "+ NOVO" e depois clique no mapa para definir a posição do warp.
        </div>
        {editingMap.warps.length === 0 && (
          <div style={{ padding:12, color:"#555", fontFamily:'"Press Start 2P", monospace', fontSize:7, textAlign:"center" }}>
            Nenhum warp.
          </div>
        )}
        {editingMap.warps.map((w, i) => (
          <div key={i} style={{ padding:"6px 10px", borderBottom:"1px solid #222",
            background: editingIdx===i ? "#1a2a1a" : "transparent", display:"flex", alignItems:"center", gap:6 }}>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#ffa500", marginBottom:2 }}>
                🚪 ({w.x},{w.y})
              </div>
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:5, color:"#888" }}>
                → {w.destMap} ({w.destX},{w.destY})
              </div>
            </div>
            <button onClick={() => startEdit(i)} style={{ ...btnBase, fontSize:5, padding:"2px 5px" }}>✏</button>
            <button onClick={() => handleDelete(i)} style={{ ...btnRed, fontSize:5, padding:"2px 5px" }}>✕</button>
          </div>
        ))}

        {editingIdx !== null && (
          <div style={{ padding:10, borderTop:"2px solid #333", background:"#0e1a0e" }}>
            <div style={{ ...lbl, color:"#fff", marginBottom:8 }}>{editingIdx===-1 ? "NOVO WARP" : "EDITAR WARP"}</div>
            <label style={lbl}>Posição X:</label>
            <input type="number" value={form.x??0} min={0} onChange={e=>setForm(f=>({...f,x:parseInt(e.target.value)||0}))} style={{...inp,marginBottom:4}} />
            <label style={lbl}>Posição Y:</label>
            <input type="number" value={form.y??0} min={0} onChange={e=>setForm(f=>({...f,y:parseInt(e.target.value)||0}))} style={{...inp,marginBottom:4}} />
            <label style={lbl}>Mapa destino:</label>
            <select value={form.destMap||""} onChange={e=>setForm(f=>({...f,destMap:e.target.value}))} style={{...sel,marginBottom:4}}>
              {allMapIds.map(id => <option key={id} value={id}>{id}</option>)}
            </select>
            <label style={lbl}>Destino X:</label>
            <input type="number" value={form.destX??0} min={0} onChange={e=>setForm(f=>({...f,destX:parseInt(e.target.value)||0}))} style={{...inp,marginBottom:4}} />
            <label style={lbl}>Destino Y:</label>
            <input type="number" value={form.destY??0} min={0} onChange={e=>setForm(f=>({...f,destY:parseInt(e.target.value)||0}))} style={{...inp,marginBottom:6}} />
            <div style={{ display:"flex", gap:6 }}>
              <button onClick={handleSave} style={btnGreen}>💾 SALVAR</button>
              <button onClick={() => setEditingIdx(null)} style={btnBase}>CANCELAR</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Connections Panel ────────────────────────────────────────────────────────
function ConnectionsPanel({
  editingMap, allMapIds, onUpdateConnections,
}: {
  editingMap: GameMap;
  allMapIds: string[];
  onUpdateConnections: (conns: MapConnection[]) => void;
}) {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [form, setForm] = useState<Partial<MapConnection>>({});

  const startEdit = (idx: number) => {
    setEditingIdx(idx);
    setForm({ ...editingMap.connections[idx] });
  };

  const startAdd = () => {
    setEditingIdx(-1);
    setForm({ direction: "up", map: allMapIds[0] || "", offset: 0 });
  };

  const handleSave = () => {
    const c: MapConnection = {
      direction: (form.direction || "up") as MapConnection["direction"],
      map: form.map || "", offset: Number(form.offset) || 0,
    };
    if (editingIdx === -1) {
      onUpdateConnections([...editingMap.connections, c]);
    } else if (editingIdx !== null) {
      const newConns = [...editingMap.connections];
      newConns[editingIdx] = c;
      onUpdateConnections(newConns);
    }
    setEditingIdx(null);
  };

  const handleDelete = (idx: number) => {
    onUpdateConnections(editingMap.connections.filter((_, i) => i !== idx));
    if (editingIdx === idx) setEditingIdx(null);
  };

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%", overflow:"hidden" }}>
      <div style={{ padding:"8px 10px", borderBottom:"1px solid #333", flexShrink:0, display:"flex", gap:6, alignItems:"center" }}>
        <span style={{ ...lbl, color:"#fff" }}>Conexões ({editingMap.connections.length})</span>
        <button onClick={startAdd} style={{ ...btnGreen, fontSize:6, padding:"3px 7px", marginLeft:"auto" }}>+ NOVA</button>
      </div>
      <div style={{ flex:1, overflow:"auto" }}>
        <div style={{ padding:"6px 10px", fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#888" }}>
          Conexões permitem transição contínua entre mapas nas bordas.
        </div>
        {editingMap.connections.length === 0 && (
          <div style={{ padding:12, color:"#555", fontFamily:'"Press Start 2P", monospace', fontSize:7, textAlign:"center" }}>
            Nenhuma conexão.
          </div>
        )}
        {editingMap.connections.map((c, i) => (
          <div key={i} style={{ padding:"6px 10px", borderBottom:"1px solid #222",
            background: editingIdx===i ? "#1a1a2a" : "transparent", display:"flex", alignItems:"center", gap:6 }}>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#cc88ff", marginBottom:2 }}>
                {DIR_ARROWS[c.direction]} {c.direction.toUpperCase()}
              </div>
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:5, color:"#888" }}>
                {c.map} off:{c.offset}
              </div>
            </div>
            <button onClick={() => startEdit(i)} style={{ ...btnBase, fontSize:5, padding:"2px 5px" }}>✏</button>
            <button onClick={() => handleDelete(i)} style={{ ...btnRed, fontSize:5, padding:"2px 5px" }}>✕</button>
          </div>
        ))}

        {editingIdx !== null && (
          <div style={{ padding:10, borderTop:"2px solid #333", background:"#0e0e1a" }}>
            <div style={{ ...lbl, color:"#fff", marginBottom:8 }}>{editingIdx===-1 ? "NOVA CONEXÃO" : "EDITAR CONEXÃO"}</div>
            <label style={lbl}>Direção:</label>
            <select value={form.direction||"up"} onChange={e=>setForm(f=>({...f,direction:e.target.value as any}))} style={{...sel,marginBottom:4}}>
              {DIRECTIONS.map(d => <option key={d} value={d}>{DIR_ARROWS[d]} {d}</option>)}
            </select>
            <label style={lbl}>Mapa conectado:</label>
            <select value={form.map||""} onChange={e=>setForm(f=>({...f,map:e.target.value}))} style={{...sel,marginBottom:4}}>
              {allMapIds.map(id => <option key={id} value={id}>{id}</option>)}
            </select>
            <label style={lbl}>Offset:</label>
            <input type="number" value={form.offset??0}
              onChange={e=>setForm(f=>({...f,offset:parseInt(e.target.value)||0}))} style={{...inp,marginBottom:6}} />
            <div style={{ display:"flex", gap:6 }}>
              <button onClick={handleSave} style={btnGreen}>💾 SALVAR</button>
              <button onClick={() => setEditingIdx(null)} style={btnBase}>CANCELAR</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Map Props Panel ──────────────────────────────────────────────────────────
function MapPropsPanel({
  editingMap, onUpdate,
}: {
  editingMap: GameMap;
  onUpdate: (fields: Partial<GameMap>) => void;
}) {
  const [resW, setResW] = useState(String(editingMap.width));
  const [resH, setResH] = useState(String(editingMap.height));
  const [music, setMusic] = useState(editingMap.music || "");
  const [encounter, setEncounter] = useState(editingMap.encounterMap || "");
  const [secTs, setSecTs] = useState(editingMap.secondary_tileset || "petalburg");
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    setResW(String(editingMap.width));
    setResH(String(editingMap.height));
    setMusic(editingMap.music || "");
    setEncounter(editingMap.encounterMap || "");
    setSecTs(editingMap.secondary_tileset || "petalburg");
  }, [editingMap.id]);

  const handleResize = () => {
    const w = parseInt(resW) || editingMap.width;
    const h = parseInt(resH) || editingMap.height;
    if (w < 5 || h < 5 || w > 200 || h > 200) { alert("Dimensões inválidas (5-200)."); return; }
    if (w === editingMap.width && h === editingMap.height) return;
    const resized = resizeMap(editingMap, w, h);
    onUpdate({ width: resized.width, height: resized.height, cells: resized.cells });
    flash();
  };

  const handleApplyProps = () => {
    onUpdate({ secondary_tileset: secTs, music, encounterMap: encounter });
    flash();
  };

  const flash = () => { setApplied(true); setTimeout(() => setApplied(false), 2000); };

  return (
    <div style={{ padding:12, display:"flex", flexDirection:"column", gap:10, overflow:"auto" }}>
      <div style={{ ...lbl, color:"#aaa" }}>PROPRIEDADES DO MAPA</div>

      {applied && (
        <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#48ff48",
          padding:"5px 8px", background:"#1a3a1a", border:"1px solid #48a848", borderRadius:4 }}>
          ✓ Aplicado!
        </div>
      )}

      <div style={{ padding:"8px 10px", background:"#111", border:"1px solid #333", borderRadius:4 }}>
        <div style={{ ...lbl, color:"#fff", marginBottom:6 }}>TILESET SECUNDÁRIO</div>
        <select value={secTs} onChange={e => setSecTs(e.target.value)} style={{ ...sel, marginBottom:6 }}>
          {SECONDARY_ATLASES.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>

      <div style={{ padding:"8px 10px", background:"#111", border:"1px solid #333", borderRadius:4 }}>
        <div style={{ ...lbl, color:"#fff", marginBottom:6 }}>MÚSICA</div>
        <input value={music} onChange={e => setMusic(e.target.value)} style={{ ...inp, marginBottom:4 }} placeholder="MUS_NOME" />
        <div style={{ ...lbl, color:"#fff", marginBottom:6, marginTop:8 }}>ENCONTROS (mapa ID)</div>
        <input value={encounter} onChange={e => setEncounter(e.target.value)} style={{ ...inp }} placeholder="MAP_ROTA" />
      </div>

      <button onClick={handleApplyProps} style={btnGreen}>✓ APLICAR PROPRIEDADES</button>

      <div style={{ padding:"8px 10px", background:"#111", border:"1px solid #333", borderRadius:4 }}>
        <div style={{ ...lbl, color:"#fff", marginBottom:6 }}>REDIMENSIONAR MAPA</div>
        <div style={{ ...lbl, color:"#888", marginBottom:6 }}>
          Atual: {editingMap.width}×{editingMap.height}
        </div>
        <div style={{ display:"flex", gap:6, marginBottom:6 }}>
          <div style={{ flex:1 }}>
            <label style={lbl}>Largura:</label>
            <input type="number" value={resW} onChange={e=>setResW(e.target.value)} style={{ ...inp, marginTop:2 }} min={5} max={200} />
          </div>
          <div style={{ flex:1 }}>
            <label style={lbl}>Altura:</label>
            <input type="number" value={resH} onChange={e=>setResH(e.target.value)} style={{ ...inp, marginTop:2 }} min={5} max={200} />
          </div>
        </div>
        <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#888", marginBottom:6 }}>
          Tiles extras serão preenchidos com tile #1.
        </div>
        <button onClick={handleResize} style={{ ...btnBase, background:"#664400", border:"1px solid #ffa500", width:"100%" }}>
          📐 REDIMENSIONAR
        </button>
      </div>
    </div>
  );
}

// ─── New Map Dialog ───────────────────────────────────────────────────────────
function NewMapDialog({ onClose, onCreate }: {
  onClose: () => void;
  onCreate: (map: GameMap) => void;
}) {
  const [mapId, setMapId] = useState("MAP_CUSTOM_");
  const [name, setName] = useState("Custom Map");
  const [width, setWidth] = useState("80");
  const [height, setHeight] = useState("80");
  const [tileset, setTileset] = useState("petalburg");
  const [err, setErr] = useState("");

  const handleCreate = () => {
    const id = mapId.trim().toUpperCase().replace(/\s+/g, "_");
    if (!id) { setErr("ID obrigatório."); return; }
    const w = parseInt(width) || 20;
    const h = parseInt(height) || 20;
    if (w < 5 || h < 5 || w > 500 || h > 500) { setErr("Dimensões: 5-500."); return; }
    const map: GameMap = {
      id, name: id, displayName: name || id,
      width: w, height: h,
      cells: Array(w * h).fill(null).map(() => ({ m: 1, c: 0, b: 0, enc: 0 })),
      npcs: [], warps: [], connections: [],
      encounterMap: "", music: "",
      secondary_tileset: tileset,
    };
    onCreate(map);
    onClose();
  };

  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.8)", zIndex:500, display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div style={{ background:"#12122a", border:"2px solid #48a848", borderRadius:8, padding:24, minWidth:300, maxWidth:420 }}>
        <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:10, color:"#48a848", marginBottom:16 }}>NOVO MAPA</div>
        {err && <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#ff4444", marginBottom:8 }}>{err}</div>}
        <label style={lbl}>ID do mapa (MAP_NOME):</label>
        <input value={mapId} onChange={e => setMapId(e.target.value.toUpperCase())} style={{ ...inp, marginBottom:8 }} />
        <label style={lbl}>Nome de exibição:</label>
        <input value={name} onChange={e => setName(e.target.value)} style={{ ...inp, marginBottom:8 }} />
        <div style={{ display:"flex", gap:8, marginBottom:8 }}>
          <div style={{ flex:1 }}>
            <label style={lbl}>Largura:</label>
            <input type="number" value={width} onChange={e=>setWidth(e.target.value)} style={{ ...inp, marginTop:2 }} min={5} max={500} />
          </div>
          <div style={{ flex:1 }}>
            <label style={lbl}>Altura:</label>
            <input type="number" value={height} onChange={e=>setHeight(e.target.value)} style={{ ...inp, marginTop:2 }} min={5} max={500} />
          </div>
        </div>
        <label style={lbl}>Tileset secundário:</label>
        <select value={tileset} onChange={e=>setTileset(e.target.value)} style={{ ...sel, marginBottom:16 }}>
          {SECONDARY_ATLASES.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <div style={{ display:"flex", gap:8 }}>
          <button onClick={handleCreate} style={{ ...btnGreen, flex:1 }}>✓ CRIAR</button>
          <button onClick={onClose} style={{ ...btnBase, flex:1 }}>CANCELAR</button>
        </div>
      </div>
    </div>
  );
}

// ─── Sprite Card ──────────────────────────────────────────────────────────────
function SpriteCard({ path, label, src, isCustom, onImport, onExport, onReset }: {
  path: string; label: string; src: string; isCustom: boolean;
  onImport: () => void; onExport: () => void; onReset: () => void;
}) {
  const isPlayer = path.startsWith("player/");
  return (
    <div style={{ background:"#0e1a2a", border:`2px solid ${isCustom ? "#48a848" : "#2a2a3a"}`,
      borderRadius:6, padding:10, display:"flex", flexDirection:"column", alignItems:"center", gap:6,
      width: isPlayer ? 110 : 90, flexShrink:0 }}>
      <div style={{ position:"relative" }}>
        <img src={src} key={src}
          style={{ imageRendering:"pixelated", width: isPlayer ? 48 : 32, height: isPlayer ? 96 : 64, display:"block" }} alt={label} />
        {isCustom && (
          <div style={{ position:"absolute", top:-4, right:-4, background:"#48a848", borderRadius:"50%",
            width:10, height:10, display:"flex", alignItems:"center", justifyContent:"center",
            fontFamily:'"Press Start 2P", monospace', fontSize:5, color:"#fff" }}>★</div>
        )}
      </div>
      <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:5, color: isCustom ? "#48ff48" : "#aaa",
        textAlign:"center", wordBreak:"break-word", maxWidth:"100%" }}>
        {label}
      </div>
      <button onClick={onImport} title="Importar PNG customizado"
        style={{ ...btnBase, fontSize:5, padding:"4px 6px", width:"100%", background:"#1a3a5a", border:"1px solid #4488cc" }}>
        ⬆ IMPORT
      </button>
      <button onClick={onExport} title="Exportar PNG atual"
        style={{ ...btnBase, fontSize:5, padding:"4px 6px", width:"100%" }}>
        ⬇ EXPORT
      </button>
      {isCustom && (
        <button onClick={onReset} title="Restaurar sprite padrão"
          style={{ ...btnRed, fontSize:5, padding:"4px 6px", width:"100%" }}>
          🔄 RESET
        </button>
      )}
    </div>
  );
}

// ─── Sprite Editor ────────────────────────────────────────────────────────────
const ALL_PLAYER_SPRITES = [
  { key: "player/brendan_walk.png", label: "Brendan" },
  { key: "player/may_walk.png",     label: "May" },
];

function SpriteEditor() {
  const [revision, setRevision] = useState(0);
  const [msg, setMsg] = useState("");

  const refresh = () => setRevision(r => r + 1);
  const notify = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3500); };

  const handleImport = (path: string) => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.onchange = e => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const dataUrl = ev.target?.result as string;
        setCustomSprite(path, dataUrl);
        refresh();
        notify(`✓ "${path.split("/").pop()}" importado! Volte ao jogo para ver.`);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const handleExport = async (path: string) => {
    try {
      const blob = await exportSpriteAsBlob(BASE, path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = path.split("/").pop() || "sprite.png";
      a.click();
      URL.revokeObjectURL(url);
    } catch { alert("Erro ao exportar sprite"); }
  };

  const handleReset = (path: string) => {
    clearCustomSprite(path);
    refresh();
    notify(`✓ "${path.split("/").pop()}" restaurado ao padrão.`);
  };

  const getSrc = (path: string) => {
    return getCustomSpriteUrl(path) || `${BASE}pokeemerald/sprites/${path}`;
  };

  return (
    <div style={{ padding:16, display:"flex", flexDirection:"column", gap:16 }}>
      {msg && (
        <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7,
          color: msg.startsWith("✓") ? "#48a848" : "#ffaa00",
          padding:"6px 10px", background:"#0e1a0e", border:"1px solid #48a848", borderRadius:4 }}>
          {msg}
        </div>
      )}

      <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#888", lineHeight:1.8 }}>
        Importe PNGs customizados para substituir sprites.<br/>
        Sprites customizados são salvos no navegador (★ = customizado).
      </div>

      <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:9, color:"#fff" }}>
        PERSONAGEM PRINCIPAL
      </div>
      <div style={{ display:"flex", gap:12, flexWrap:"wrap" }}>
        {ALL_PLAYER_SPRITES.map(({ key, label }) => (
          <SpriteCard key={key + revision} path={key} label={label}
            src={getSrc(key)} isCustom={hasCustomSprite(key)}
            onImport={() => handleImport(key)}
            onExport={() => handleExport(key)}
            onReset={() => handleReset(key)} />
        ))}
      </div>

      <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:9, color:"#fff", marginTop:8 }}>
        NPCs
      </div>
      <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
        {NPC_SPRITES.map(npcPath => (
          <SpriteCard key={npcPath + revision} path={npcPath}
            label={npcPath.replace("npcs/","").replace(".png","")}
            src={getSrc(npcPath)} isCustom={hasCustomSprite(npcPath)}
            onImport={() => handleImport(npcPath)}
            onExport={() => handleExport(npcPath)}
            onReset={() => handleReset(npcPath)} />
        ))}
      </div>
    </div>
  );
}

// ─── Character Editor ─────────────────────────────────────────────────────────
function CharacterEditor() {
  const { player, setPlayer, maps, setScene } = useGame();
  const [charTab, setCharTab] = useState<"info"|"sprites">("info");
  const [name, setName] = useState(player.name);
  const [gender, setGender] = useState<"male"|"female">(player.gender);
  const [mapId, setMapId] = useState(player.mapId);
  const [px, setPx] = useState(String(player.x));
  const [py, setPy] = useState(String(player.y));
  const [ok, setOk] = useState(false);
  const [spriteRev, setSpriteRev] = useState(0);

  const handleApply = () => {
    setPlayer({ name: name.trim() || "RED", gender, mapId, x: parseInt(px)||0, y: parseInt(py)||0 });
    setOk(true); setTimeout(() => setOk(false), 2000);
  };

  const selectedMap = maps[mapId];
  const playerSrc = getCustomSpriteUrl(`player/${gender}_walk.png`) || `${BASE}pokeemerald/sprites/player/${gender}_walk.png`;

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
      {/* Sub-tabs */}
      <div style={{ display:"flex", gap:4, padding:"8px 12px", borderBottom:"2px solid #333", flexShrink:0 }}>
        <button onClick={() => setCharTab("info")}
          style={{ ...btnBase, background: charTab==="info" ? "#48a848":"#333" }}>
          🧍 PERSONAGEM
        </button>
        <button onClick={() => setCharTab("sprites")}
          style={{ ...btnBase, background: charTab==="sprites" ? "#48a848":"#333" }}>
          🖼 SPRITES
        </button>
        <div style={{ flex:1 }} />
        <button onClick={() => setScene("overworld")} style={{ ...btnBase, background:"#333", fontSize:7 }}>
          ← JOGO
        </button>
      </div>

      <div style={{ flex:1, overflow:"auto" }}>
        {charTab === "info" && (
          <div style={{ padding:20, display:"flex", flexDirection:"column", gap:14, maxWidth:480 }}>
            <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:10, color:"#fff", marginBottom:4 }}>
              EDITAR PERSONAGEM
            </div>

            <div style={{ display:"flex", gap:20, alignItems:"flex-start" }}>
              <div style={{ textAlign:"center" }}>
                <img src={playerSrc} key={playerSrc + spriteRev}
                  style={{ imageRendering:"pixelated", width:32, height:64, display:"block", margin:"0 auto 4px" }} alt="player" />
                <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#888" }}>SPRITE</div>
              </div>
              <div style={{ flex:1 }}>
                <label style={lbl}>Personagem / Sprite:</label>
                <div style={{ display:"flex", gap:8, marginTop:6 }}>
                  {PLAYER_SPRITES.map(ps => (
                    <button key={ps.key} onClick={() => { setGender(ps.key as any); setSpriteRev(r=>r+1); }}
                      style={{ ...btnBase, background: gender===ps.key ? "#48a848":"#333", flex:1, fontSize:7 }}>
                      {ps.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label style={lbl}>Nome do jogador (máx. 12):</label>
            <input value={name} onChange={e => setName(e.target.value)} style={inp} maxLength={12} />

            <label style={lbl}>Mapa inicial:</label>
            <select value={mapId} onChange={e => setMapId(e.target.value)} style={sel}>
              {Object.keys(maps).map(id => (
                <option key={id} value={id}>{maps[id]?.displayName || id}</option>
              ))}
            </select>

            <label style={lbl}>Posição inicial (X, Y):</label>
            <div style={{ display:"flex", gap:8 }}>
              <input type="number" value={px} onChange={e => setPx(e.target.value)} style={{...inp, flex:1}}
                placeholder="X" min={0} max={selectedMap ? selectedMap.width-1 : 999} />
              <input type="number" value={py} onChange={e => setPy(e.target.value)} style={{...inp, flex:1}}
                placeholder="Y" min={0} max={selectedMap ? selectedMap.height-1 : 999} />
            </div>
            {selectedMap && (
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#888" }}>
                Mapa: {selectedMap.width}×{selectedMap.height} tiles
              </div>
            )}

            {ok && (
              <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:8, color:"#48a848",
                padding:"6px 10px", background:"#1a3a1a", border:"1px solid #48a848", borderRadius:4 }}>
                ✓ Aplicado!
              </div>
            )}

            <button onClick={handleApply} style={btnGreen}>✓ APLICAR MUDANÇAS</button>
          </div>
        )}

        {charTab === "sprites" && <SpriteEditor />}
      </div>
    </div>
  );
}

// ─── Map Editor ───────────────────────────────────────────────────────────────
function MapEditor() {
  const { maps, updateMap, addMap, deleteMap } = useGame();
  const mapIds = Object.keys(maps);

  const [selectedMapId, setSelectedMapId] = useState(mapIds[0] || "");
  const [mode, setMode] = useState<EditMode>("tiles");
  const [tool, setTool] = useState<TileTool>("brush");
  const [brush, setBrush] = useState<Brush>({ w:1, h:1, ids:[1] });
  const [palBrushRect, setPalBrushRect] = useState<PalBrush>({ x:0, y:0, w:1, h:1 });
  const [palTab, setPalTab] = useState<"primary"|string>("primary");
  const selectedTile = brush.ids[0] ?? 1;
  const [displayName, setDisplayName] = useState("");
  const [editingMap, setEditingMap] = useState<GameMap | null>(null);
  const [notification, setNotification] = useState("");
  const [showNewMap, setShowNewMap] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickingCell, setPickingCell] = useState<((x:number,y:number)=>void)|null>(null);

  const [atlasGeneral, setAtlasGeneral] = useState<HTMLImageElement | null>(null);
  const [atlasSecondary, setAtlasSecondary] = useState<HTMLImageElement | null>(null);
  const [atlasOverlay, setAtlasOverlay] = useState<HTMLImageElement | null>(null);
  const [palSecondaryImg, setPalSecondaryImg] = useState<HTMLImageElement | null>(null);
  const [secondaryName, setSecondaryName] = useState("petalburg");
  const [overlayBrush, setOverlayBrush] = useState<{ w:number; h:number; ids:number[] }>({ w:1, h:1, ids:[1] });
  const [overlayPalBrush, setOverlayPalBrush] = useState<PalBrush>({ x:0, y:0, w:1, h:1 });
  const [propPlacingVariant, setPropPlacingVariant] = useState<{ src: string; w: number; h: number } | null>(null);

  const currentMap = maps[selectedMapId];

  useEffect(() => {
    if (!currentMap) return;
    setEditingMap({ ...currentMap, cells: [...currentMap.cells], npcs: [...currentMap.npcs], warps: [...currentMap.warps], connections: [...currentMap.connections] });
    setDisplayName(currentMap.displayName);
    const secTs = currentMap.secondary_tileset || (currentMap as any).secondary_tileset_raw;
    const name = secTs ? (secTs.startsWith("gTileset_") ? tilesetToName(secTs) : secTs) : "petalburg";
    setSecondaryName(name);
    setConfirmDelete(false);
  }, [selectedMapId]);

  useEffect(() => {
    // Limpa qualquer primary antigo (podia ser atlas_general de 32 cols, agora só usamos pixil de 16 cols)
    localStorage.removeItem("custom_tileset_primary");
    // Usa custom upload de pixil se existir, senão usa o arquivo padrão
    const customPixil = localStorage.getItem("custom_tileset_custom_pixil");
    loadImg(customPixil || `${BASE}pokeemerald/tilesets/atlas_custom_pixil.png`).then(setAtlasGeneral);
    loadImg(`${BASE}pokeemerald/tilesets/atlas_overlay.png`).then(img => setAtlasOverlay(img));
  }, []);

  useEffect(() => {
    const custom = localStorage.getItem(`custom_tileset_${secondaryName}`);
    loadImg(custom || `${BASE}pokeemerald/tilesets/atlas_${secondaryName}.png`).then(img => {
      setAtlasSecondary(img);
      setPalSecondaryImg(img);
    });
  }, [secondaryName]);

  useEffect(() => {
    if (palTab === "primary") return;
    const custom = localStorage.getItem(`custom_tileset_${palTab}`);
    loadImg(custom || `${BASE}pokeemerald/tilesets/atlas_${palTab}.png`).then(img => {
      setPalSecondaryImg(img);
      setAtlasSecondary(img);
    });
  }, [palTab]);

  // When editingMap.secondary_tileset changes via props panel, update secondaryName
  useEffect(() => {
    if (editingMap?.secondary_tileset && editingMap.secondary_tileset !== secondaryName) {
      setSecondaryName(editingMap.secondary_tileset);
    }
  }, [editingMap?.secondary_tileset]);

  const handlePaint = useCallback((x: number, y: number) => {
    if (!editingMap) return;
    if (x < 0 || y < 0 || x >= editingMap.width || y >= editingMap.height) return;

    if (pickingCell) {
      pickingCell(x, y);
      setPickingCell(null);
      return;
    }

    if (mode === "tiles") {
      if (tool === "eyedropper") {
        const cell = editingMap.cells[y * editingMap.width + x];
        if (cell) {
          setBrush({ w:1, h:1, ids:[cell.m] });
          setPalBrushRect({ x:0, y:0, w:1, h:1 });
          setTool("brush");
        }
        return;
      }
      if (tool === "fill") {
        const targetTile = editingMap.cells[y * editingMap.width + x]?.m ?? 1;
        const newCells = floodFill(editingMap.cells, editingMap.width, editingMap.height, x, y, targetTile, selectedTile);
        setEditingMap(m => m ? { ...m, cells: newCells } : m);
        return;
      }
      // Stamp full brush
      const newCells = [...editingMap.cells];
      for (let by = 0; by < brush.h; by++) {
        for (let bx = 0; bx < brush.w; bx++) {
          const mx = x + bx, my = y + by;
          if (mx < 0 || my < 0 || mx >= editingMap.width || my >= editingMap.height) continue;
          const idx = my * editingMap.width + mx;
          newCells[idx] = { ...newCells[idx], m: brush.ids[by * brush.w + bx] };
        }
      }
      setEditingMap(m => m ? { ...m, cells: newCells } : m);
    } else if (mode === "collision") {
      const newCells = [...editingMap.cells];
      const idx = y * editingMap.width + x;
      newCells[idx] = { ...newCells[idx], c: newCells[idx].c > 0 ? 0 : 1 };
      setEditingMap(m => m ? { ...m, cells: newCells } : m);
    } else if (mode === "overlay") {
      const newCells = [...editingMap.cells];
      for (let by = 0; by < overlayBrush.h; by++) {
        for (let bx = 0; bx < overlayBrush.w; bx++) {
          const mx = x + bx, my = y + by;
          if (mx < 0 || my < 0 || mx >= editingMap.width || my >= editingMap.height) continue;
          const cellIdx = my * editingMap.width + mx;
          const tileId = overlayBrush.ids[by * overlayBrush.w + bx];
          newCells[cellIdx] = { ...newCells[cellIdx], o: tileId };
        }
      }
      setEditingMap(m => m ? { ...m, cells: newCells } : m);
    } else if (mode === "propobjs") {
      if (!propPlacingVariant) return;
      const existing = editingMap.propObjects || [];
      const newProp: PropObject = {
        id: `prop_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,
        src: propPlacingVariant.src,
        x, y,
        w: propPlacingVariant.w,
        h: propPlacingVariant.h,
        impassable: true,
      };
      setEditingMap(m => m ? { ...m, propObjects: [...existing, newProp] } : m);
    } else if (mode === "npcs" || mode === "warps") {
      // handled by sub-panels via pickingCell or direct click
    }
  }, [editingMap, mode, tool, brush, selectedTile, overlayBrush, pickingCell, propPlacingVariant]);

  const handleSave = () => {
    if (!editingMap) return;
    updateMap(selectedMapId, { ...editingMap, displayName });
    notify("✓ Mapa salvo e aplicado ao jogo!");
  };

  const handleSaveToFile = async () => {
    if (!editingMap) return;
    const map = { ...editingMap, displayName };
    try {
      const res = await fetch("/api/save-map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(map),
      });
      const json = await res.json();
      if (json.ok) {
        notify("✓ Mapa gravado no arquivo em disco!");
      } else {
        notify("✗ Erro ao gravar: " + (json.error || "desconhecido"));
      }
    } catch (e: any) {
      notify("✗ Falha na requisição: " + e.message);
    }
  };

  const handleExport = () => {
    if (!editingMap) return;
    const data = JSON.stringify({ ...editingMap, displayName }, null, 2);
    const a = document.createElement("a");
    a.href = "data:application/json;charset=utf-8," + encodeURIComponent(data);
    a.download = `${selectedMapId}.json`;
    a.click();
  };

  const handleImport = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".json";
    input.onchange = e => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const data = JSON.parse(ev.target?.result as string);
          if (!data.cells || !data.width) { alert("JSON inválido: precisa de 'cells' e 'width'."); return; }
          const importedId = (data.id || "").toString().trim().toUpperCase();
          const isDifferentMap = importedId && importedId !== selectedMapId;
          if (isDifferentMap && !maps[importedId]) {
            // Create as brand-new map
            const newMap: GameMap = {
              id: importedId,
              name: importedId,
              displayName: data.displayName || importedId,
              width: data.width,
              height: data.height,
              cells: data.cells,
              npcs: data.npcs || [],
              warps: data.warps || [],
              connections: data.connections || [],
              encounterMap: data.encounterMap || "",
              music: data.music || "",
              secondary_tileset: data.secondary_tileset || "petalburg",
            };
            addMap(newMap);
            setSelectedMapId(importedId);
            notify(`✓ Mapa "${newMap.displayName}" importado e criado!`);
          } else {
            // Overwrite current map tiles
            setEditingMap(prev => prev ? { ...prev, ...data } : prev);
            if (data.displayName) setDisplayName(data.displayName);
            notify("✓ Mapa importado! Clique SALVAR para aplicar.");
          }
        } catch { alert("Erro ao ler JSON"); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const handleImportTileset = () => {
    const isPrimary = palTab === "primary";
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/png,image/jpeg,image/webp";
    input.onchange = e => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const dataUrl = ev.target?.result as string;
        const key = isPrimary ? "custom_tileset_primary" : `custom_tileset_${palTab}`;
        localStorage.setItem(key, dataUrl);
        loadImg(dataUrl).then(img => {
          if (isPrimary) { setAtlasGeneral(img); }
          else { setAtlasSecondary(img); setPalSecondaryImg(img); }
          notify("✓ Tileset importado e salvo!");
        });
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const handleExportTileset = () => {
    const isPrimary = palTab === "primary";
    const img = isPrimary ? atlasGeneral : palSecondaryImg;
    if (!img?.naturalWidth) { notify("Tileset não carregado."); return; }
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = isPrimary ? "atlas_general.png" : `atlas_${palTab}.png`;
    a.click();
  };

  const handleReplaceTile = () => {
    const isPrimary = palTab === "primary";
    const currentImg = isPrimary ? atlasGeneral : palSecondaryImg;
    if (!currentImg?.naturalWidth) { notify("Tileset não carregado."); return; }
    const tileIdx = isPrimary ? selectedTile : (selectedTile - 512);
    if (tileIdx < 0) { notify("Selecione um tile primeiro."); return; }
    const atlasCols = isPrimary ? PRIMARY_COLS : SECONDARY_COLS;
    const tx = (tileIdx % atlasCols) * TILE;
    const ty = Math.floor(tileIdx / atlasCols) * TILE;

    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/png,image/jpeg,image/webp";
    input.onchange = e => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      loadImg(url).then(tileImg => {
        const canvas = document.createElement("canvas");
        canvas.width = currentImg.naturalWidth; canvas.height = currentImg.naturalHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(currentImg, 0, 0);
        ctx.drawImage(tileImg, 0, 0, tileImg.naturalWidth, tileImg.naturalHeight, tx, ty, TILE, TILE);
        URL.revokeObjectURL(url);
        const dataUrl = canvas.toDataURL("image/png");
        const key = isPrimary ? "custom_tileset_primary" : `custom_tileset_${palTab}`;
        localStorage.setItem(key, dataUrl);
        loadImg(dataUrl).then(newImg => {
          if (isPrimary) { setAtlasGeneral(newImg); }
          else { setPalSecondaryImg(newImg); setAtlasSecondary(newImg); }
          notify(`✓ Tile #${tileIdx} substituído!`);
        });
      });
    };
    input.click();
  };

  const handleResetTileset = () => {
    const isPrimary = palTab === "primary";
    const key = isPrimary ? "custom_tileset_primary" : `custom_tileset_${palTab}`;
    localStorage.removeItem(key);
    if (isPrimary) {
      loadImg(`${BASE}pokeemerald/tilesets/atlas_general.png`).then(setAtlasGeneral);
    } else {
      loadImg(`${BASE}pokeemerald/tilesets/atlas_${palTab}.png`).then(img => { setPalSecondaryImg(img); setAtlasSecondary(img); });
    }
    notify("✓ Tileset restaurado ao padrão!");
  };

  const handleDeleteMap = () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    deleteMap(selectedMapId);
    const remaining = Object.keys(maps).filter(id => id !== selectedMapId);
    if (remaining.length > 0) setSelectedMapId(remaining[0]);
    setConfirmDelete(false);
    notify("✓ Mapa deletado!");
  };

  const handleCreateMap = (map: GameMap) => {
    addMap(map);
    setSelectedMapId(map.id);
    notify(`✓ Mapa "${map.displayName}" criado!`);
  };

  const notify = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(""), 3000);
  };

  const secCount = palSecondaryImg?.naturalWidth
    ? Math.floor((palSecondaryImg.naturalHeight / TILE) * SECONDARY_COLS)
    : 0;

  const handleSelectBrush = useCallback((rect: PalBrush) => {
    const isPrimary = palTab === "primary";
    const cols = isPrimary ? PAL_PRIMARY_COLS : PAL_SECONDARY_COLS;
    const baseOffset = isPrimary ? 0 : 512;
    const count = isPrimary ? 512 : (secCount || 192);
    const ids: number[] = [];
    for (let dy = 0; dy < rect.h; dy++) {
      for (let dx = 0; dx < rect.w; dx++) {
        const localIdx = (rect.y + dy) * cols + (rect.x + dx);
        ids.push(baseOffset + Math.min(localIdx, count - 1));
      }
    }
    setPalBrushRect(rect);
    setBrush({ w: rect.w, h: rect.h, ids });
  }, [palTab, secCount]);

  const allMapIds = Object.keys(maps);

  const activeModeColor = (m: EditMode) => {
    if (mode !== m) return "#333";
    const c: Record<EditMode, string> = {
      tiles: "#2a6a2a", collision: "#6a1a1a", npcs: "#1a2a6a",
      warps: "#6a4000", connections: "#4a1a6a", props: "#2a2a6a", overlay: "#5a2a6a",
      propobjs: "#885500",
    };
    return c[m];
  };

  if (!editingMap) return (
    <div style={{ padding:20, color:"#aaa", fontFamily:'"Press Start 2P", monospace', fontSize:8 }}>
      {mapIds.length === 0 ? "Nenhum mapa. Crie um!" : "Carregando..."}
    </div>
  );

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%", overflow:"hidden" }}>
      {showNewMap && <NewMapDialog onClose={() => setShowNewMap(false)} onCreate={handleCreateMap} />}

      {/* Top bar */}
      <div style={{ background:"#1a1a2e", padding:"6px 10px", display:"flex", gap:6, flexWrap:"wrap", alignItems:"center", borderBottom:"2px solid #333", flexShrink:0 }}>
        <select value={selectedMapId} onChange={e => setSelectedMapId(e.target.value)} style={{ ...sel, minWidth:150, maxWidth:200 }}>
          {allMapIds.map(id => <option key={id} value={id}>{maps[id]?.displayName || id}</option>)}
        </select>
        <input value={displayName} onChange={e => setDisplayName(e.target.value)}
          style={{ ...inp, minWidth:120, maxWidth:180 }} placeholder="Nome do mapa" title="Renomear mapa" />
        <button onClick={handleSave} style={btnGreen} title="Salvar e aplicar ao jogo">
          💾 SALVAR
        </button>
        <button onClick={handleSaveToFile} style={{ ...btnGreen, background:"#1a5a1a", border:"1px solid #44cc44" }} title="Gravar mapa no arquivo em disco (permanente)">
          📁 GRAVAR
        </button>
        <button onClick={handleExport} style={btnBase} title="Exportar JSON">⬇ EXPORT</button>
        <button onClick={handleImport} style={btnBase} title="Importar JSON">⬆ IMPORT</button>
        <button onClick={() => setShowNewMap(true)} style={{ ...btnBase, background:"#1a3a5a", border:"1px solid #4488cc" }} title="Criar novo mapa">
          ➕ NOVO
        </button>
        <button
          onClick={handleDeleteMap}
          style={{ ...btnBase, background: confirmDelete ? "#8a0000" : "#3a1a1a", border:`1px solid ${confirmDelete?"#ff4444":"#662222"}` }}
          title={confirmDelete ? "Clique novamente para confirmar" : "Deletar este mapa"}>
          {confirmDelete ? "⚠ CONFIRMAR?" : "🗑 DELETAR"}
        </button>
        {confirmDelete && (
          <button onClick={() => setConfirmDelete(false)} style={{ ...btnBase, fontSize:7, padding:"4px 7px" }}>
            CANCELAR
          </button>
        )}
        {notification && (
          <span style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7, color: notification.startsWith("✓") ? "#48ff48" : "#ffaa00" }}>
            {notification}
          </span>
        )}
      </div>

      {/* Tool bar */}
      <div style={{ background:"#111122", padding:"5px 10px", display:"flex", gap:4, borderBottom:"2px solid #333", flexShrink:0, flexWrap:"wrap", alignItems:"center" }}>
        {([
          { m:"tiles" as EditMode, label:"🖌 TILES" },
          { m:"overlay" as EditMode, label:"🌿 OVERLAY" },
          { m:"collision" as EditMode, label:"⛔ COLISÃO" },
          { m:"npcs" as EditMode, label:"👤 NPCs" },
          { m:"warps" as EditMode, label:"🚪 WARPS" },
          { m:"connections" as EditMode, label:"🔗 CONEXÕES" },
          { m:"propobjs" as EditMode, label:"🌳 PROPS" },
          { m:"props" as EditMode, label:"⚙ MAPA" },
        ]).map(({ m, label }) => (
          <button key={m} onClick={() => { setMode(m); if (m !== "propobjs") setPropPlacingVariant(null); }}
            style={{ ...btnBase, background: activeModeColor(m), fontSize:6, padding:"4px 8px" }}>
            {label}
          </button>
        ))}
        {mode === "tiles" && (
          <>
            <div style={{ width:1, background:"#333", alignSelf:"stretch", margin:"0 4px" }} />
            {([
              { t:"brush" as TileTool, label:"✏ PINCEL" },
              { t:"fill" as TileTool, label:"🪣 BALDE" },
              { t:"eyedropper" as TileTool, label:"💧 CONTA-GOTAS" },
            ]).map(({ t, label }) => (
              <button key={t} onClick={() => setTool(t)}
                style={{ ...btnBase, background: tool===t ? "#888800":"#222", fontSize:6, padding:"4px 8px" }}>
                {label}
              </button>
            ))}
          </>
        )}
        {pickingCell && (
          <span style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#ffa500", marginLeft:8 }}>
            ⚡ Clique no mapa para selecionar posição…
          </span>
        )}
        <span style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#666", marginLeft:"auto" }}>
          {editingMap.width}×{editingMap.height} | {brush.w > 1 || brush.h > 1 ? `Brush: ${brush.w}×${brush.h}` : `Tile: #${selectedTile}`}
        </span>
      </div>

      {/* Main area */}
      <div style={{ flex:1, display:"flex", overflow:"hidden" }}>
        {/* Map canvas */}
        <div style={{ flex:1, overflow:"auto", background:"#0a0a18", padding:8 }}>
          <MapCanvas
            editingMap={editingMap}
            atlasGeneral={atlasGeneral}
            atlasSecondary={atlasSecondary}
            atlasOverlay={atlasOverlay}
            mode={mode}
            tool={tool}
            brushW={brush.w}
            brushH={brush.h}
            onPaint={handlePaint}
            propPlacingVariant={propPlacingVariant}
          />
        </div>

        {/* Right panel */}
        <div style={{ width:260, background:"#111122", borderLeft:"2px solid #333", display:"flex", flexDirection:"column", overflow:"hidden" }}>

          {mode === "tiles" && (
            <>
              <div style={{ display:"flex", borderBottom:"2px solid #333", flexShrink:0, padding:"4px 7px", alignItems:"center" }}>
                <span style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#48a848" }}>
                  🎨 TILESET PIXIL
                </span>
              </div>
              <div style={{ flexShrink:0, padding:"4px 6px", borderBottom:"1px solid #333", display:"flex", flexWrap:"wrap", gap:4, alignItems:"center" }}>
                <button onClick={handleImportTileset} title="Importar atlas PNG completo"
                  style={{ ...btnBase, fontSize:5, padding:"4px 6px", background:"#2a2a5a", border:"1px solid #4444aa" }}>
                  📁 IMPORTAR
                </button>
                <button onClick={handleExportTileset} title="Exportar atlas atual como PNG"
                  style={{ ...btnBase, fontSize:5, padding:"4px 6px" }}>
                  ⬇ EXPORTAR
                </button>
                <button onClick={handleReplaceTile} title={`Substituir tile #${palTab === "primary" ? selectedTile : selectedTile - 512} com um PNG`}
                  style={{ ...btnBase, fontSize:5, padding:"4px 6px", background:"#3a2a0a", border:"1px solid #aa8800" }}>
                  🔲 TILE #{palTab === "primary" ? selectedTile : selectedTile - 512}
                </button>
                {(localStorage.getItem(palTab === "primary" ? "custom_tileset_primary" : `custom_tileset_${palTab}`) !== null) && (
                  <button onClick={handleResetTileset} title="Restaurar tileset padrão"
                    style={{ ...btnRed, fontSize:5, padding:"4px 6px" }}>
                    🔄 RESET
                  </button>
                )}
              </div>
              <div style={{ flex:1, overflow:"auto" }}>
                {palTab === "primary"
                  ? <TilePalette key="primary" atlasImg={atlasGeneral} atlasCols={PRIMARY_COLS} cols={PAL_PRIMARY_COLS} count={512} brushRect={palTab==="primary" ? palBrushRect : {x:0,y:0,w:1,h:1}} baseOffset={0} onSelectBrush={handleSelectBrush} />
                  : <TilePalette key={palTab + "_" + (palSecondaryImg?.src || "loading")} atlasImg={palSecondaryImg} atlasCols={SECONDARY_COLS} cols={PAL_SECONDARY_COLS} count={secCount || 192} brushRect={palTab!=="primary" ? palBrushRect : {x:0,y:0,w:1,h:1}} baseOffset={512} onSelectBrush={handleSelectBrush} />
                }
              </div>
            </>
          )}

          {mode === "overlay" && (
            <>
              <div style={{ padding:"8px 10px", borderBottom:"1px solid #333", flexShrink:0 }}>
                <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#cc88ff", marginBottom:6 }}>
                  🌿 SOBREPOSIÇÃO
                </div>
                <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#888", lineHeight:"1.8" }}>
                  Clique para pintar overlay.<br/>Clique no mesmo tile para apagar.
                </div>
                <div style={{ marginTop:8, display:"flex", gap:6, alignItems:"center" }}>
                  <div style={{ fontFamily:'"Press Start 2P", monospace', fontSize:6, color:"#aaa" }}>
                    {overlayBrush.w > 1 || overlayBrush.h > 1 ? `Brush: ${overlayBrush.w}×${overlayBrush.h}` : `Tile: #${overlayBrush.ids[0]}`}
                  </div>
                  <button onClick={() => setOverlayBrush({ w:1, h:1, ids:[0] })}
                    style={{ ...btnRed, fontSize:5, padding:"3px 6px" }}>🗑 APAGAR</button>
                </div>
              </div>
              <div style={{ flex:1, overflow:"auto" }}>
                {atlasOverlay && atlasOverlay.naturalWidth > 0 ? (
                  <TilePalette
                    key="overlay"
                    atlasImg={atlasOverlay}
                    atlasCols={8}
                    cols={8}
                    count={Math.floor(atlasOverlay.naturalHeight / TILE) * 8}
                    brushRect={overlayPalBrush}
                    baseOffset={0}
                    onSelectBrush={rect => {
                      const OV_COLS = 8;
                      const totalTiles = Math.floor(atlasOverlay!.naturalHeight / TILE) * OV_COLS;
                      const ids: number[] = [];
                      for (let dy = 0; dy < rect.h; dy++) {
                        for (let dx = 0; dx < rect.w; dx++) {
                          const palIdx = (rect.y + dy) * OV_COLS + (rect.x + dx);
                          ids.push(Math.min(palIdx, totalTiles - 1) + 1);
                        }
                      }
                      setOverlayBrush({ w: rect.w, h: rect.h, ids });
                      setOverlayPalBrush(rect);
                    }}
                  />
                ) : atlasOverlay && atlasOverlay.naturalWidth === 0 ? (
                  <div style={{ padding:12, color:"#c44", fontFamily:'"Press Start 2P", monospace', fontSize:6, lineHeight:1.8 }}>
                    ⚠ atlas_overlay.png<br/>não encontrado.<br/><br/>Coloque o arquivo em:<br/>public/pokeemerald/<br/>tilesets/
                  </div>
                ) : (
                  <div style={{ padding:12, color:"#555", fontFamily:'"Press Start 2P", monospace', fontSize:6 }}>
                    Carregando…
                  </div>
                )}
              </div>
            </>
          )}

          {mode === "collision" && (
            <div style={{ padding:14, fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#ccc", lineHeight:2 }}>
              <div style={{ color:"#fff", marginBottom:10 }}>MODO COLISÃO</div>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:8 }}>
                <div style={{ width:16, height:16, background:"rgba(220,40,40,0.7)", border:"1px solid #f00", flexShrink:0 }} />
                <span>Bloqueado</span>
              </div>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:16 }}>
                <div style={{ width:16, height:16, background:"#333", border:"1px solid #555", flexShrink:0 }} />
                <span>Passável</span>
              </div>
              <div style={{ color:"#888", fontSize:6, lineHeight:"1.8" }}>
                Clique ou arraste para alternar colisão nas células do mapa.
              </div>
            </div>
          )}

          {mode === "npcs" && (
            <div style={{ flex:1, overflow:"hidden", display:"flex", flexDirection:"column" }}>
              <NpcPanel
                editingMap={editingMap}
                onUpdateNpcs={npcs => setEditingMap(m => m ? { ...m, npcs } : m)}
              />
            </div>
          )}

          {mode === "warps" && (
            <div style={{ flex:1, overflow:"hidden", display:"flex", flexDirection:"column" }}>
              <WarpsPanel
                editingMap={editingMap}
                allMapIds={allMapIds}
                onUpdateWarps={warps => setEditingMap(m => m ? { ...m, warps } : m)}
                onPickCell={cb => setPickingCell(() => cb)}
              />
            </div>
          )}

          {mode === "connections" && (
            <div style={{ flex:1, overflow:"hidden", display:"flex", flexDirection:"column" }}>
              <ConnectionsPanel
                editingMap={editingMap}
                allMapIds={allMapIds}
                onUpdateConnections={connections => setEditingMap(m => m ? { ...m, connections } : m)}
              />
            </div>
          )}

          {mode === "propobjs" && (
            <div style={{ flex:1, overflow:"hidden", display:"flex", flexDirection:"column" }}>
              <PropObjectsPanel
                editingMap={editingMap}
                onUpdateProps={propObjects => setEditingMap(m => m ? { ...m, propObjects } : m)}
                onSelectVariant={setPropPlacingVariant}
                selectedVariant={propPlacingVariant}
              />
            </div>
          )}

          {mode === "props" && (
            <div style={{ flex:1, overflow:"auto" }}>
              <MapPropsPanel
                editingMap={editingMap}
                onUpdate={fields => setEditingMap(m => m ? { ...m, ...fields } : m)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main EditorScene ─────────────────────────────────────────────────────────
export default function EditorScene() {
  const { setScene } = useGame();
  const [tab, setTab] = useState<EditorTab>("map");

  return (
    <div style={{ position:"fixed", inset:0, background:"#0d0d1a", zIndex:200, display:"flex", flexDirection:"column", overflow:"hidden" }}>
      <div style={{ background:"#12122a", borderBottom:"2px solid #333", display:"flex", alignItems:"center", padding:"8px 12px", gap:8, flexShrink:0 }}>
        <span style={{ fontFamily:'"Press Start 2P", monospace', fontSize:10, color:"#48a848", marginRight:4 }}>✏ EDITOR</span>
        {(["map","character"] as EditorTab[]).map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{ ...btnBase, background: tab===t ? "#48a848":"#333" }}>
            {t === "map" ? "🗺 MAPA" : "🧍 PERSONAGEM"}
          </button>
        ))}
        <div style={{ flex:1 }} />
        <button onClick={() => setScene("overworld")}
          style={{ ...btnBase, background:"#aa2222", border:"1px solid #dd4444" }}>
          ✕ FECHAR
        </button>
      </div>

      <div style={{ flex:1, overflow:"hidden" }}>
        {tab === "map" && <MapEditor />}
        {tab === "character" && (
          <div style={{ height:"100%", overflow:"auto" }}>
            <CharacterEditor />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Style helpers ────────────────────────────────────────────────────────────
const lbl: React.CSSProperties = {
  fontFamily:'"Press Start 2P", monospace', fontSize:7, color:"#aaa", display:"block",
};
const inp: React.CSSProperties = {
  fontFamily:'"Press Start 2P", monospace', fontSize:8,
  background:"#1a1a2e", color:"#fff", border:"1px solid #444",
  borderRadius:4, padding:"6px 8px", outline:"none", width:"100%", boxSizing:"border-box",
};
const sel: React.CSSProperties = { ...inp, cursor:"pointer" };
const btnBase: React.CSSProperties = {
  fontFamily:'"Press Start 2P", monospace', fontSize:8,
  background:"#333", color:"#fff", border:"1px solid #555",
  borderRadius:4, padding:"6px 10px", cursor:"pointer",
};
const btnGreen: React.CSSProperties = { ...btnBase, background:"#2a6a2a", border:"1px solid #48a848" };
const btnRed: React.CSSProperties = { ...btnBase, background:"#6a1a1a", border:"1px solid #aa3333" };
