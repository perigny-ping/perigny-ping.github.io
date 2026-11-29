@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo  ============================================================
echo    Planifier la mise a jour automatique du site
echo  ============================================================
echo.
echo  La tache s'executera toutes les heures, tant que la session
echo  Windows est ouverte. Elle met la base a jour, regenere le site
echo  et le publie sur Netlify si un jeton est configure.
echo.

if not exist "tools\.netlify-secret.json" (
  echo  [ATTENTION] tools\.netlify-secret.json est absent :
  echo              la tache mettra a jour les fichiers locaux mais
  echo              ne publiera rien en ligne.
  echo.
)

schtasks /query /tn "PerignyPing-Maj" >nul 2>nul
if not errorlevel 1 (
  echo  Une tache existe deja, elle va etre remplacee.
  schtasks /delete /tn "PerignyPing-Maj" /f >nul 2>nul
)

schtasks /create /tn "PerignyPing-Maj" /tr "\"%~dp0mise-a-jour.cmd\" --silencieux" /sc hourly /mo 1 /f
if errorlevel 1 (
  echo.
  echo  [ERREUR] La creation de la tache a echoue.
  echo.
  pause
  exit /b 1
)

echo.
echo  ============================================================
echo    Tache « PerignyPing-Maj » creee : toutes les heures.
echo    Pour la supprimer : schtasks /delete /tn PerignyPing-Maj /f
echo  ============================================================
echo.
pause
