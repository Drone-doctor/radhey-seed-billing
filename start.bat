@echo off
title Radhey Seed Enterprize - Billing Server
cd /d "%~dp0"
echo Starting Radhey Seed Enterprize Billing & GST Software...
start "" http://localhost:3000
node server.js
pause
