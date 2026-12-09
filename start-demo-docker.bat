@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\docker-demo.ps1" %*
if errorlevel 1 (
  echo.
  echo Docker demo failed. See the error above.
  pause
  exit /b 1
)
endlocal
