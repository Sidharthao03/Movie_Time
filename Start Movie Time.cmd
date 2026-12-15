@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 LTS or newer from nodejs.org first.
  pause
  exit /b 1
)
if not exist "node_modules\tsx\package.json" (
  call npm ci --no-fund --no-audit
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 goto failed
)
node --import tsx scripts/desktop.mjs %*
if errorlevel 1 goto failed
exit /b 0
:failed
echo Movie Time could not start. See the error above.
pause
exit /b 1
