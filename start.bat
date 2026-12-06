@echo off
REM Launch the stream tool from anywhere - installs deps + builds, then serves dist/client/.
REM Override the port with: set PORT=5000 && start.bat
cd /d "%~dp0"

if "%PORT%"=="" set "PORT=4000"
echo Stream tool on port %PORT%

REM Install deps only on a fresh checkout.
if not exist node_modules ( call npm install )
if errorlevel 1 goto :err

REM Dev mode (live updates via HMR, one process): set DEV=true && start.bat
if /i "%DEV%"=="true" (
  echo Dev server HMR: http://localhost:5173/control/
  call npm run dev
  goto :eof
)

REM Build the app (src/ -> dist/client/) and the server (server/ -> dist/server/); dist/server/index.js serves dist/client/.
call npm run build
if errorlevel 1 goto :err

echo Control panel:  http://localhost:%PORT%/control/
echo OBS scenes:     http://localhost:%PORT%/scenes/<id>/
node dist/server/index.js
goto :eof

:err
echo Build or install failed. & exit /b 1
