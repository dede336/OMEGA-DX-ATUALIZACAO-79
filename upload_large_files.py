#!/usr/bin/env python3
import os, base64, json, urllib.request, urllib.error, time

TOKEN = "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"
REPO = "dede336/OMEGA"
BRANCH = "source"
BASE = "/home/runner/workspace"

headers = {
    "Authorization": f"token {TOKEN}",
    "Content-Type": "application/json",
    "User-Agent": "OmegaUploader"
}

LARGE_FILES = [
    "artifacts/omega-dx10/assets/images/icon.png",
    "artifacts/omega-dx10/assets/images/logo.png",
    "artifacts/omega-dx10/assets/images/bermuda_poliester.png",
    "artifacts/omega-dx10/assets/images/blusa_social.png",
    "artifacts/omega-dx10/assets/images/digifarm-bg.png",
    "artifacts/omega-dx10/assets/images/map_bg.png",
    "artifacts/omega-dx10/assets/images/lucemon-satan-mode-sprite.png",
    "artifacts/omega-dx10/assets/images/oculos_escuro_fitado.png",
    "artifacts/omega-dx10/assets/images/piece_agulha.png",
    "artifacts/omega-dx10/assets/images/piece_linha.png",
    "artifacts/omega-dx10/assets/images/piece_tecido.png",
    "artifacts/omega-dx10/assets/images/pulseira_ouro.png",
    "artifacts/omega-dx10/assets/images/tenis_corrida.png",
    "artifacts/omega-dx10/assets/images/earth_status.gif",
    "artifacts/omega-dx10/assets/images/fire_status.gif",
    "artifacts/omega-dx10/assets/images/fusion_crimson.gif",
    "artifacts/omega-dx10/assets/images/ice_status.gif",
    "artifacts/omega-dx10/assets/images/light_status.gif",
    "artifacts/omega-dx10/assets/images/metal_status.gif",
    "artifacts/omega-dx10/assets/images/omegamon_digivolve.gif",
    "artifacts/omega-dx10/assets/images/omegamon_fusion_intro.gif",
    "artifacts/omega-dx10/assets/images/plant_status.gif",
    "artifacts/omega-dx10/assets/images/water_status.gif",
    "artifacts/omega-dx10/assets/images/wind_status.gif",
    "artifacts/omega-dx10/assets/images/characters/gulusGammamon.gif",
    "artifacts/omega-dx10/assets/images/characters/imperialDramonPM_status.gif",
    "artifacts/omega-dx10/assets/images/characters/rosemonBurstMode_status.gif",
    "artifacts/omega-dx10/assets/images/maps/acess_glacier.png",
    "artifacts/omega-dx10/assets/images/maps/chaos_brain.png",
    "artifacts/omega-dx10/assets/images/maps/chip_forest.png",
    "artifacts/omega-dx10/assets/images/maps/dungeon_gulus.png",
    "artifacts/omega-dx10/assets/images/maps/map_apocalypse.png",
    "artifacts/omega-dx10/assets/images/maps/map_battlefield.png",
    "artifacts/omega-dx10/assets/images/maps/map_core.png",
    "artifacts/omega-dx10/assets/images/maps/map_fog.png",
    "artifacts/omega-dx10/assets/images/maps/map_lab.png",
    "artifacts/omega-dx10/assets/images/maps/map_ocean.png",
    "artifacts/omega-dx10/assets/images/maps/map_omega.png",
    "artifacts/omega-dx10/assets/images/maps/map_quarantine.png",
    "artifacts/omega-dx10/assets/images/maps/map_ruins.png",
    "artifacts/omega-dx10/assets/images/maps/map_void.png",
    "artifacts/omega-dx10/assets/images/maps/map_volcano.png",
]

def get_sha(path):
    url = f"https://api.github.com/repos/{REPO}/contents/{path}?ref={BRANCH}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read()).get("sha")
    except:
        return None

def upload_file(rel_path):
    full_path = os.path.join(BASE, rel_path)
    if not os.path.exists(full_path):
        print(f"  SKIP (nao existe): {rel_path}")
        return False
    size = os.path.getsize(full_path)
    if size > 50_000_000:
        print(f"  SKIP (>50MB): {rel_path}")
        return False
    with open(full_path, "rb") as f:
        content = base64.b64encode(f.read()).decode()
    sha = get_sha(rel_path)
    payload = {"message": f"add {os.path.basename(rel_path)}", "content": content, "branch": BRANCH}
    if sha:
        payload["sha"] = sha
    url = f"https://api.github.com/repos/{REPO}/contents/{rel_path}"
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers, method="PUT")
    try:
        with urllib.request.urlopen(req) as r:
            r.read()
            return True
    except urllib.error.HTTPError as e:
        err = e.read().decode()
        print(f"  ERRO: {err[:100]}")
        return False

total = len(LARGE_FILES)
for i, f in enumerate(LARGE_FILES):
    size = os.path.getsize(os.path.join(BASE, f)) if os.path.exists(os.path.join(BASE, f)) else 0
    print(f"[{i+1}/{total}] {os.path.basename(f)} ({size//1024}KB)...")
    ok = upload_file(f)
    if ok:
        print(f"  OK")
    time.sleep(0.5)

print("\nConcluido! Agora dispare o build novamente no GitHub Actions.")
