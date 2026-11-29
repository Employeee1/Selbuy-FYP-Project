@echo off
cd /d "%~dp0"
node qa_manual_tests.js > qa_manual_output.txt 2>&1
type qa_manual_output.txt
echo.
echo Done. You can close this window.
pause
