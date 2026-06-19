#!/usr/bin/env python3
import os, base64, json, urllib.request, urllib.error, time

TOKEN = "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"
REPO = "dede336/OMEGA"
BRANCH = "source"
BASE = "/home/runner/workspace"
BATCH = 80

SKIP_DIRS = {
    ".git", "node_modules", ".expo", "dist", "build",
    "__pycache__", ".cache", ".pnpm-store", ".pnpm",
    "android", "ios", ".turbo", "coverage", ".next"
}
SKIP_FILES = {"push.sh", "upload_to_github.py", "zipFile.zip"}
MAX_SIZE = 500_000

INCLUDE_PATHS = [".github", "artifacts/omega-dx10", "lib", "scripts"]
INCLUDE_ROOT_FILES = ["package.json", "pnpm-workspace.yaml", ".gitattributes", "replit.md"]

headers = {
    "Authorization": f"token {TOKEN}",
    "Content-Type": "application/json",
    "User-Agent": "OmegaUploader"
}

def api(method, path, data=None, retry=3):
    url = f"https://api.github.com{path}"
    body = json.dumps(data).encode() if data else None
    for attempt in range(retry):
        req = urllib.request.Request(url, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            err = json.loads(e.read())
            if attempt < retry - 1 and e.code >= 500:
                time.sleep(3)
                continue
            return err
    return {}

def collect_files():
    files = []
    for f in INCLUDE_ROOT_FILES:
        full = os.path.join(BASE, f)
        if os.path.exists(full):
            files.append((f, full))
    for inc in INCLUDE_PATHS:
        inc_full = os.path.join(BASE, inc)
        if not os.path.exists(inc_full):
            continue
        for root, dirs, filenames in os.walk(inc_full):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith('.')]
            for f in filenames:
                if f in SKIP_FILES:
                    continue
                full = os.path.join(root, f)
                rel = os.path.relpath(full, BASE)
                try:
                    if os.path.getsize(full) <= MAX_SIZE:
                        files.append((rel, full))
                except:
                    pass
    return files

print("Coletando arquivos...")
files = collect_files()
print(f"Total: {len(files)} arquivos em lotes de {BATCH}")

# Get base commit
ref_data = api("GET", f"/repos/{REPO}/git/ref/heads/{BRANCH}")
parent_sha = None
base_tree_sha = None

if "object" in ref_data:
    parent_sha = ref_data["object"]["sha"]
    c = api("GET", f"/repos/{REPO}/git/commits/{parent_sha}")
    base_tree_sha = c.get("tree", {}).get("sha")
else:
    temp = api("GET", f"/repos/{REPO}/git/ref/heads/temp")
    if "object" in temp:
        parent_sha = temp["object"]["sha"]
        c = api("GET", f"/repos/{REPO}/git/commits/{parent_sha}")
        base_tree_sha = c.get("tree", {}).get("sha")

# Process in batches
batches = [files[i:i+BATCH] for i in range(0, len(files), BATCH)]
current_parent = parent_sha
current_tree = base_tree_sha

for b_idx, batch in enumerate(batches):
    print(f"\nLote {b_idx+1}/{len(batches)} ({len(batch)} arquivos)...")
    tree_items = []
    for i, (rel, full) in enumerate(batch):
        try:
            with open(full, "rb") as fh:
                content = base64.b64encode(fh.read()).decode()
            blob = api("POST", f"/repos/{REPO}/git/blobs", {"content": content, "encoding": "base64"})
            if "sha" in blob:
                tree_items.append({"path": rel, "mode": "100644", "type": "blob", "sha": blob["sha"]})
        except Exception as e:
            print(f"  Erro {rel}: {e}")

    tree_payload = {"tree": tree_items}
    if current_tree:
        tree_payload["base_tree"] = current_tree

    tree = api("POST", f"/repos/{REPO}/git/trees", tree_payload)
    if "sha" not in tree:
        print(f"Erro na tree: {tree}")
        continue

    commit_payload = {"message": f"upload lote {b_idx+1}/{len(batches)}", "tree": tree["sha"]}
    if current_parent:
        commit_payload["parents"] = [current_parent]

    commit = api("POST", f"/repos/{REPO}/git/commits", commit_payload)
    if "sha" not in commit:
        print(f"Erro no commit: {commit}")
        continue

    current_parent = commit["sha"]
    current_tree = tree["sha"]
    print(f"  Lote {b_idx+1} salvo.")

print("\nAtualizando branch...")
if ref_data.get("ref"):
    api("PATCH", f"/repos/{REPO}/git/refs/heads/{BRANCH}", {"sha": current_parent, "force": True})
else:
    api("POST", f"/repos/{REPO}/git/refs", {"ref": f"refs/heads/{BRANCH}", "sha": current_parent})

print(f"\n✓ Pronto! github.com/{REPO}/tree/{BRANCH}")
print("Va em Settings > Branches e mude o padrao para 'source'")
print("Depois va em Actions e dispare o build do APK!")
