@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-demo.ps1" %*
if errorlevel 1 (
  echo.
  echo Demo could not start. See the error above.
  pause
  exit /b 1
)
endlocal
