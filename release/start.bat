@echo off
REM Launch Streaming Suite from a downloaded release: no install, no build, bundled Node.
REM Override the port with: set PORT=5000 && start.bat  (Twitch login needs 4000, see README)
cd /d "%~dp0"

if "%PORT%"=="" set "PORT=4000"
echo Streaming Suite on port %PORT%
echo Control panel:  http://localhost:%PORT%/control/
echo OBS scenes:     http://localhost:%PORT%/scenes/^<id^>/
runtime\node.exe dist/server/index.js
