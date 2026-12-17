@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo MyShelf Open requires Node.js 22.13 or newer.
  pause
  exit /b 1
)
if exist dist\.local-art goto build
if not exist dist\index.html goto build
if exist dist\studio.js goto launch
:build
(
  if not exist node_modules\esbuild call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 exit /b 1
  node scripts\build.mjs
  if errorlevel 1 exit /b 1
)
:launch
node scripts\start.mjs --open
if errorlevel 1 pause
