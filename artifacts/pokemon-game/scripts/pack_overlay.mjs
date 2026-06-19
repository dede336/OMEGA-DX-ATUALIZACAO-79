import fs from "fs";
import path from "path";
import { PNG } from "pngjs";

const TILE = 16;
const ATLAS_COLS = 16;
const TILES_DIR = "/tmp/overlay_tiles/tiles";
const OUT = "public/pokeemerald/tilesets/atlas_overlay.png";

function readPNG(filepath) {
  return new Promise((resolve, reject) => {
    const data = fs.readFileSync(filepath);
    const png = new PNG();
    png.parse(data, (err, img) => {
      if (err) reject(err);
      else resolve(img);
    });
  });
}

function isTileBlank(img, tx, ty) {
  const startX = tx * TILE;
  const startY = ty * TILE;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const idx = ((startY + y) * img.width + (startX + x)) * 4;
      if (img.data[idx + 3] > 8) return false;
    }
  }
  return true;
}

function copyTile(src, tx, ty, dst, dstIdx) {
  const srcX = tx * TILE, srcY = ty * TILE;
  const dstX = (dstIdx % ATLAS_COLS) * TILE;
  const dstY = Math.floor(dstIdx / ATLAS_COLS) * TILE;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const si = ((srcY + y) * src.width + (srcX + x)) * 4;
      const di = ((dstY + y) * dst.width + (dstX + x)) * 4;
      dst.data[di]   = src.data[si];
      dst.data[di+1] = src.data[si+1];
      dst.data[di+2] = src.data[si+2];
      dst.data[di+3] = src.data[si+3];
    }
  }
}

async function main() {
  const files = fs.readdirSync(TILES_DIR)
    .filter(f => f.toLowerCase().endsWith(".png"))
    .sort();

  console.log(`Found ${files.length} PNG files`);

  // First pass: collect all non-blank tiles
  const allTiles = []; // { img, tx, ty, filename }

  for (const fn of files) {
    const fp = path.join(TILES_DIR, fn);
    let img;
    try { img = await readPNG(fp); } catch(e) { console.warn(`Skip ${fn}: ${e.message}`); continue; }

    const cols = Math.floor(img.width / TILE);
    const rows = Math.floor(img.height / TILE);
    if (cols === 0 || rows === 0) { console.log(`Skip ${fn}: too small (${img.width}x${img.height})`); continue; }

    let count = 0;
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        if (!isTileBlank(img, tx, ty)) {
          allTiles.push({ img, tx, ty, filename: fn });
          count++;
        }
      }
    }
    console.log(`  ${fn} (${img.width}x${img.height}) → ${count} tiles`);
  }

  console.log(`\nTotal non-blank tiles: ${allTiles.length}`);

  // Deduplicate tiles (same pixel data)
  const seen = new Set();
  const unique = [];
  for (const t of allTiles) {
    const key = (() => {
      const buf = Buffer.alloc(TILE * TILE * 4);
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const si = ((t.ty * TILE + y) * t.img.width + (t.tx * TILE + x)) * 4;
          const di = (y * TILE + x) * 4;
          buf[di]   = t.img.data[si];
          buf[di+1] = t.img.data[si+1];
          buf[di+2] = t.img.data[si+2];
          buf[di+3] = t.img.data[si+3];
        }
      }
      return buf.toString("base64").slice(0, 64);
    })();
    if (!seen.has(key)) { seen.add(key); unique.push(t); }
  }

  console.log(`Unique tiles after dedup: ${unique.length}`);

  // Build atlas
  const rows = Math.ceil(unique.length / ATLAS_COLS) || 1;
  const atlas = new PNG({ width: ATLAS_COLS * TILE, height: rows * TILE, filterType: -1 });
  atlas.data.fill(0);

  for (let i = 0; i < unique.length; i++) {
    copyTile(unique[i].img, unique[i].tx, unique[i].ty, atlas, i);
  }

  const buf = PNG.sync.write(atlas);
  fs.writeFileSync(OUT, buf);
  console.log(`\nWrote ${OUT} (${atlas.width}x${atlas.height}) with ${unique.length} tiles`);
}

main().catch(e => { console.error(e); process.exit(1); });
