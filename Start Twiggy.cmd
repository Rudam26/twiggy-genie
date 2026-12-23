@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 26 and try again.
  pause
  exit /b 1
)
powershell -NoProfile -Command "try { if ((Invoke-RestMethod 'http://127.0.0.1:3000/health' -TimeoutSec 1).ok) { exit 0 } } catch {}; exit 1"
if not errorlevel 1 (
  start "" "http://127.0.0.1:3000/"
  exit /b 0
)
if not exist node_modules\vite (
  call npm.cmd ci
  if errorlevel 1 goto problem
)
call npm.cmd run build
if errorlevel 1 goto problem
echo Keep this window open during the demo. Press Ctrl+C to stop Twiggy.
set PORT=3000
set HOST=127.0.0.1
start "" /b powershell -NoProfile -Command "for ($i=0; $i -lt 10; $i++) { Start-Sleep -Milliseconds 500; try { if ((Invoke-RestMethod 'http://127.0.0.1:3000/health' -TimeoutSec 1).ok) { Start-Process 'http://127.0.0.1:3000/'; break } } catch {} }"
node server/index.js
if errorlevel 1 goto problem
exit /b 0
:problem
echo Twiggy could not start. Check the error above.
pause
exit /b 1
