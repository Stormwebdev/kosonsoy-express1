@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Paketlar o'rnatilmoqda...
  call npm install
  if errorlevel 1 (
    echo Paketlarni o'rnatishda xatolik yuz berdi.
    pause
    exit /b 1
  )
)
start "Kosonsoy Express API" cmd /k "cd /d ""%~dp0"" && npm run dev:api"
start "Kosonsoy Express Frontend" cmd /k "cd /d ""%~dp0"" && npm run dev"
echo Brauzerda http://localhost:5173 manzilini oching.
pause
