@echo off
rem ============================================================
rem  XiaoXueSheng Action - local preview launcher
rem
rem  KEEP THIS FILE PURE ASCII.
rem  cmd.exe parses batch files using the console code page.
rem  Chinese text in here breaks the parser (commands get split
rem  mid-byte: "'robepath' is not recognized ..."), so all
rem  Chinese output lives in tools/serve.py instead.
rem ============================================================
setlocal EnableExtensions
cd /d "%~dp0"

set "PY="

if not exist "dist\index.html" goto :no_dist
if not exist "tools\serve.py" goto :no_serve

echo.
echo  ============================================
echo     XiaoXueSheng Action - local preview
echo  ============================================
echo.
echo  Looking for Python ...

rem 1. py launcher, then plain python on PATH
call :probecmd "py -3"
call :probecmd "python"

rem 2. common per-user / machine install locations
call :probepath "%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
call :probepath "%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
call :probepath "%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
call :probepath "%ProgramFiles%\Python313\python.exe"
call :probepath "%ProgramFiles%\Python312\python.exe"
call :probepath "C:\Python313\python.exe"
call :probepath "C:\Python312\python.exe"

rem 3. runtime bundled with this DSH install (last resort)
call :probepath "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"

if not defined PY goto :no_python

echo  Using: %PY%
rem keep the console UTF-8 so Python can print Chinese
chcp 65001 >nul 2>&1
echo.
rem  This project's build output is dist/; pinned to port 8000.
%PY% "tools\serve.py" --root "dist" --port 8000 %*
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" echo  [warn] server exited with code %RC%
pause
exit /b %RC%


:probecmd
if defined PY goto :eof
%~1 -c "import sys" >nul 2>&1
if errorlevel 1 goto :eof
set "PY=%~1"
goto :eof


:probepath
if defined PY goto :eof
if not exist "%~1" goto :eof
"%~1" -c "import sys;raise SystemExit(0 if sys.version_info>=(3,8) else 1)" >nul 2>&1
if errorlevel 1 goto :eof
set "PY=%~1"
goto :eof


:no_dist
echo.
echo  [ERROR] dist\index.html not found.
echo.
echo  dist\ is this project's build output. Rebuild it first:
echo.
echo    cd web ^&^& npm ci ^&^& npm run build
echo.
echo  or re-export the Godot project into dist\index.html.
echo.
pause
exit /b 1


:no_serve
echo.
echo  [ERROR] tools\serve.py not found.
echo.
echo  This launcher needs tools\serve.py from the repository.
echo.
pause
exit /b 1


:no_python
echo.
echo  [ERROR] No Python 3.8+ found on this machine.
echo.
echo  Install one of these, then run this .bat again:
echo.
echo    1) winget install Python.Python.3.12
echo.
echo    2) https://www.python.org/downloads/
echo       tick "Add python.exe to PATH" during setup.
echo.
pause
exit /b 1
