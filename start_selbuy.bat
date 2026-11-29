@echo off
cd /d "%~dp0"
start "Selbuy ML" cmd /k "cd /d %~dp0selbuy_ml\service && venv\Scripts\activate && uvicorn app:app --host 127.0.0.1 --port 8000"
start "Selbuy Backend" cmd /k "cd /d %~dp0selbuy_backend && npm run dev"
start "Selbuy Frontend" cmd /k "cd /d %~dp0selbuy_frontend && npm run dev"
