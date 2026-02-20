@echo off
echo ========================================
echo  Gym Heart Rate Monitor - Quick Start
echo ========================================
echo.

echo [1/3] Starting Docker services...
docker-compose up -d

echo.
echo [2/3] Waiting for services to be ready...
timeout /t 5 /nobreak > nul

echo.
echo [3/3] Checking service health...
curl -s http://localhost:3001/health

echo.
echo ========================================
echo  Services Started!
echo ========================================
echo.
echo  MQTT Broker:  localhost:1883
echo  API Server:   http://localhost:3001
echo  Web Dashboard: http://localhost:8080
echo.
echo ========================================
echo  Next Steps:
echo ========================================
echo.
echo  1. Open web dashboard: http://localhost:8080
echo  2. Run gateway with Coospo sensor:
echo     python coospo_gateway.py
echo.
echo  To stop services: docker-compose down
echo.
pause
