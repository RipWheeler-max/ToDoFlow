@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>&1
if errorlevel 1 goto neednode
node.exe -e "if(!process.features || !require('node:sqlite').DatabaseSync)process.exit(1)" >nul 2>&1
if errorlevel 1 goto neednode
if not exist "client\dist\index.html" goto extract
if not exist "sync\local\preview.mjs" goto extract
node.exe sync\local\preview.mjs
if errorlevel 1 goto failed
popd
exit /b 0
:neednode
echo Please install Node.js 22.23 or newer with node:sqlite.
goto failed
:extract
echo Extract the entire ToDoFlow Next folder before launching.
:failed
pause
popd
exit /b 1
