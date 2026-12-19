@echo off
setlocal
pushd "%~dp0client" || exit /b 1
where node.exe >nul 2>&1 || goto requirements
where cargo.exe >nul 2>&1 || goto requirements
where npm.cmd >nul 2>&1 || goto requirements
call npm.cmd install --no-audit --no-fund
if errorlevel 1 goto failed
call npm.cmd test
if errorlevel 1 goto failed
call npm.cmd run tauri -- build --bundles nsis
if errorlevel 1 goto failed
echo Installer is in client\src-tauri\target\release\bundle\nsis
popd
exit /b 0
:requirements
echo Install Node.js, Rust MSVC, Visual Studio C++ Build Tools and WebView2.
:failed
popd
pause
exit /b 1
