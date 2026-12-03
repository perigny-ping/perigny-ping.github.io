@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo  ============================================================
echo    PERIGNY PING - mise a jour des donnees du site
echo  ============================================================
echo.

rem --- 1. Verification des prerequis -------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo  [ERREUR] Node.js n'est pas installe ou n'est pas dans le PATH.
  echo           Installez-le sur https://nodejs.org puis relancez.
  echo.
  if /i not "%~1"=="--silencieux" pause
  exit /b 1
)

set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" (
  echo  [ERREUR] Google Chrome est introuvable.
  echo           Il sert uniquement a completer les points gagnes par match.
  echo.
  if /i not "%~1"=="--silencieux" pause
  exit /b 1
)

if not exist "tools\.fftt-secret.json" (
  echo  [ERREUR] Cle API FFTT introuvable : tools\.fftt-secret.json
  echo           Sans elle, impossible de recuperer les licencies.
  echo.
  if /i not "%~1"=="--silencieux" pause
  exit /b 1
)

if /i "%~1"=="--verifier" (
  echo  Prerequis OK : Node.js, Chrome et cle API presents.
  exit /b 0
)

rem --- 2. Rafraichissement de la base ------------------------------------
echo  [1/3] Rafraichissement de la base
call node tools\refresh.mjs --avec-navigateur
if errorlevel 1 goto erreur

echo.
echo  [2/3] Generation du site
call node tools\build-data.mjs
if errorlevel 1 goto erreur

echo.
echo  [3/3] Preparation du dossier a publier (publication\)
if exist publication rmdir /s /q publication >nul 2>nul
mkdir publication
copy /y index.html publication\ >nul
xcopy assets publication\assets /E /I /Y /Q >nul
if exist publication\assets\js\data.js.bak del /q publication\assets\js\data.js.bak >nul 2>nul
type nul > publication\.nojekyll

rem --- envoi automatique si un jeton Netlify est configure -----------------
if exist "tools\.netlify-secret.json" (
  echo.
  echo  [4/4] Mise en ligne sur Netlify
  call node tools\publier-netlify.mjs
  if errorlevel 1 (
    echo  [ATTENTION] La mise en ligne a echoue. Le site en ligne garde la version precedente.
  )
)

echo.
echo  ============================================================
echo    Termine. Les donnees sont a jour.
echo    - index.html            : version locale
echo    - dossier publication\  : version a mettre en ligne
echo  ============================================================
echo.
if /i not "%~1"=="--silencieux" pause
exit /b 0

:erreur
echo.
echo  ============================================================
echo    [ERREUR] La mise a jour s'est arretee.
echo    La base et la version precedente du site sont conservees.
echo  ============================================================
echo.
if /i not "%~1"=="--silencieux" pause
exit /b 1
