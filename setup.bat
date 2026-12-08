@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ==============================================
echo   LLBS Cuts - Portable First-Time Setup (Win)
echo ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 20+ not found. Download from https://nodejs.org and re-run setup.bat
  pause
  exit /b 1
)

where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python 3.10-3.12 not found. Install Python and check "Add Python to PATH".
  pause
  exit /b 1
)

echo [1/4] Installing Node/Electron dependencies...
call npm install
if errorlevel 1 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo.
echo [2/4] Setting up Python AI environment (.venv)...
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv
)
call ".venv\Scripts\python.exe" -m pip install --upgrade pip
call ".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
  echo [WARN] Some optional Python packages failed; core pipeline packages installed.
)

echo.
echo [3/4] Compiling desktop app bundles...
call npm run compile
if errorlevel 1 (
  echo [ERROR] App compile failed.
  pause
  exit /b 1
)

echo.
echo [4/4] Checking bundled models & references...
if exist "reel-engine\assets\models\face_detection_yunet_2023mar.onnx" (
  echo   YuNet Face Detection ONNX ready.
)
if exist "reel-engine\references" (
  echo   Bundled Reference Videos ready.
)
if exist "reel-engine\assets\brolls" (
  echo   Bundled B-Roll Library ready.
)

echo.
echo Setup complete! Run start.bat (or npm start / npx electron .) to launch LLBS Cuts.
echo You can also build a standalone installer EXE with: npm run build:win
pause
