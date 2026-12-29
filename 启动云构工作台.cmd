@echo off
cd /d "%~dp0"
if not exist node_modules\esbuild (call npm ci --no-audit --no-fund || goto fail)
node scripts\studio.mjs --open
:fail
pause
