@echo off
setlocal
cd /d "%~dp0"
set PORT=8765
echo ============================================================
echo  TubeCAM v0.2.0 -- Offline 5-Axis Fiber-Laser Workstation
echo  Serving local bundle at http://127.0.0.1:%PORT%
echo  (Zero internet required. Close this window to stop.)
echo ============================================================

where python >nul 2>nul
if %ERRORLEVEL%==0 (
  start "" "http://127.0.0.1:%PORT%"
  python -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)

where py >nul 2>nul
if %ERRORLEVEL%==0 (
  start "" "http://127.0.0.1:%PORT%"
  py -3 -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)

where node >nul 2>nul
if %ERRORLEVEL%==0 (
  start "" "http://127.0.0.1:%PORT%"
  node -e "const h=require('http'),f=require('fs'),p=require('path'),m={'.html':'text/html;charset=utf-8','.js':'text/javascript','.wasm':'application/wasm'};h.createServer((q,s)=>{const u=p.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.[\/\\])+/, '');const fp=p.join(process.cwd(),u==='/'?'index.html':u);f.readFile(fp,(e,d)=>{if(e){s.writeHead(404);return s.end('Not found');}s.writeHead(200,{'Content-Type':m[p.extname(fp)]||'application/octet-stream'});s.end(d);});}).listen(%PORT%,'127.0.0.1');"
  goto :eof
)

echo [!] Neither Python 3 nor Node.js was found on PATH.
echo     Install Python 3 or Node.js 18+ so OpenCascade WASM can load over 127.0.0.1.
pause
