#!/bin/bash
# 停止本地运行的 AI Trade Workbench（开发模式）
pkill -f "node server/index.js" || true
pkill -f "vite" || true
pkill -f "concurrently -n api,web" || true
echo "已停止（如提示没有进程，说明本来就没在跑）"
