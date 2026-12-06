@echo off
rem Launcher Phone Stream Deck - double-click file ini
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-StreamDeck.ps1" %*
pause
