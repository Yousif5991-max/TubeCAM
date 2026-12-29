#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PORT="${TUBECAM_PORT:-8765}"
URL="http://127.0.0.1:${PORT}"

echo "============================================================"
echo " TubeCAM v0.2.0 — Offline 5-Axis Fiber-Laser Workstation"
echo " Serving local bundle at ${URL} (Ctrl+C to stop)"
echo "============================================================"

if command -v xdg-open >/dev/null 2>&1; then
  (sleep 0.8 && xdg-open "${URL}" >/dev/null 2>&1 || true) &
elif command -v open >/dev/null 2>&1; then
  (sleep 0.8 && open "${URL}" >/dev/null 2>&1 || true) &
fi

if command -v python3 >/dev/null 2>&1; then
  exec python3 -m http.server "${PORT}" --bind 127.0.0.1
elif command -v node >/dev/null 2>&1; then
  exec node -e "const h=require('http'),f=require('fs'),p=require('path'),m={'.html':'text/html;charset=utf-8','.js':'text/javascript','.wasm':'application/wasm'};h.createServer((q,s)=>{const u=p.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.\/)+/,'');const fp=p.join(process.cwd(),u==='/'?'index.html':u);f.readFile(fp,(e,d)=>{if(e){s.writeHead(404);return s.end('Not found');}s.writeHead(200,{'Content-Type':m[p.extname(fp)]||'application/octet-stream'});s.end(d);});}).listen(${PORT},'127.0.0.1');"
else
  echo "Error: Install python3 or node (>=18) to serve OpenCascade WASM locally." >&2
  exit 1
fi
