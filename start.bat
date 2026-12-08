@echo off
cd /d "%~dp0"
if not exist "node_modules\.bin\electron.cmd" (
  echo node_modules not found. Running setup.bat first...
  call setup.bat
  if errorlevel 1 exit /b 1
)
if not exist "dist-electron\main.js" (
  call npm run compile
)
start "" "node_modules\.bin\electron.cmd" .
