@echo off
REM Lance la plateforme sans Docker (Windows). Options : --capteur, --sans-installation
cd /d "%~dp0"
node scripts\demarrer.js %*
