#!/bin/bash

# Terminate background processes on exit
cleanup() {
    echo -e "\n\033[1;31mStopping VTuber Engine servers...\033[0m"
    kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null
    exit 0
}

trap cleanup SIGINT SIGTERM

echo -e "\033[1;35m====================================================\033[0m"
echo -e "\033[1;35m       STARTING GEMMA 4 ON-DEVICE VTUBER ENGINE     \033[0m"
echo -e "\033[1;35m====================================================\033[0m"

# 1. Start Python FastAPI backend
echo -e "\033[1;32m[1/2] Launching FastAPI Backend on http://localhost:8000...\033[0m"
python3.11 -m uvicorn main:app --app-dir backend --port 8000 --reload > backend.log 2>&1 &
BACKEND_PID=$!

# Wait a second to ensure backend started
sleep 1.5

# Check if backend process is still running
if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo -e "\033[1;31m[ERROR] Backend failed to start. Logs:\033[0m"
    cat backend.log
    exit 1
fi
echo -e "\033[1;32m      ✓ Backend running successfully (PID: $BACKEND_PID)\033[0m"

# 2. Start Vite Frontend
echo -e "\033[1;36m[2/2] Launching Vite Frontend Dev Server...\033[0m"
npm run dev --prefix frontend &
FRONTEND_PID=$!

echo -e "\033[1;32m      ✓ Frontend running successfully (PID: $FRONTEND_PID)\033[0m"
echo -e "\033[1;34m----------------------------------------------------\033[0m"
echo -e "\033[1;32m✓ Web Interface: \033[4;32mhttp://localhost:5173\033[0m"
echo -e "\033[1;34m✓ Backend Service: \033[4;34mhttp://localhost:8000\033[0m"
echo -e "\033[1;34m✓ Backend Logs saved to: backend.log\033[0m"
echo -e "\033[1;35mPress Ctrl+C to stop both servers at once.\033[0m"
echo -e "\033[1;34m----------------------------------------------------\033[0m"

# Keep script running
wait
