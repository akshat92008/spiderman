#!/usr/bin/env bash
set -euo pipefail
branch=phase/heavy-hero-animation-dec13
bundle="$(cd "$(dirname "$0")" && pwd)"
if [ "$#" -ne 1 ]; then echo 'Usage: bash install-and-push.sh /path/to/existing/spiderman-clone' >&2; exit 2; fi
repo="$(git -C "$1" rev-parse --show-toplevel)"
cd "$repo"
remote="$(git remote get-url origin)"
case "$remote" in *github.com/akshat92008/spiderman|*github.com/akshat92008/spiderman.git|*github.com:akshat92008/spiderman|*github.com:akshat92008/spiderman.git) ;; *) echo 'Wrong GitHub origin; stopping.' >&2; exit 1;; esac
if [ -n "$(git status --porcelain)" ]; then echo 'Working tree is not clean. Commit or stash your own changes first.' >&2; exit 1; fi
# Use existing Git authentication; never ask for or store a token.
git fetch origin "$branch"
if git show-ref --verify --quiet "refs/heads/$branch"; then git switch "$branch"; else git switch -c "$branch" --track "origin/$branch"; fi
git merge --ff-only "origin/$branch"
# Verify bytes before copying any of the exact uploaded animation files.
python3 - "$bundle/assets" <<'PY2'
import hashlib,json,pathlib,sys,shutil
source=pathlib.Path(sys.argv[1]); target=pathlib.Path('arachnid-skyline/public/models/spiderman/user-traversal'); manifest=json.loads((source/'manifest.json').read_text())
for item in manifest['files']:
 p=source/item['file']; data=p.read_bytes()
 assert len(data)==item['bytes'] and hashlib.sha256(data).hexdigest()==item['sha256'],f'Checksum failure: {p}'
target.mkdir(parents=True,exist_ok=True)
for item in manifest['files']: shutil.copy2(source/item['file'],target/item['file'])
shutil.copy2(source/'UAL2-LICENSE.txt',target/'UAL2-LICENSE.txt');shutil.copy2(source/'manifest.json',target/'manifest.json')
PY2
dir=arachnid-skyline/public/models/spiderman/user-traversal
git add -f "$dir/web-swing.fbx" "$dir/swing-alternate.fbx" "$dir/run-to-roll.fbx" "$dir/swing-to-land.fbx" "$dir/low-crawl.fbx" "$dir/ual2-standard.glb" "$dir/UAL2-LICENSE.txt" "$dir/manifest.json"
if ! git diff --cached --quiet; then git commit -m 'Install exact supplied traversal animation files and manifest'; fi
git push origin "HEAD:refs/heads/$branch"
echo 'Uploaded verified assets to the isolated animation branch.'
