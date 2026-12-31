@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
set "BUNDLED_NODE=%SCRIPT_DIR%..\..\node\node-v20.18.0-win-x64\node.exe"
if exist "%BUNDLED_NODE%" (
  "%BUNDLED_NODE%" "%SCRIPT_DIR%bin\aigc.mjs" %*
  exit /b %errorlevel%
)
node "%SCRIPT_DIR%bin\aigc.mjs" %*
exit /b %errorlevel%
