#!/bin/bash
# Codespaces 启动后自动构建并启动工作台（后台运行，端口 5189）。
# 数据在 codespace 的 ./data 里；codespace 休眠后重开即恢复。
set -e
cd "$(dirname "$0")/.."

if [ ! -d dist ]; then
  echo "[codespaces] 首次构建前端…"
  npm run build
fi

if curl -sf http://localhost:5189/ >/dev/null 2>&1; then
  echo "[codespaces] 工作台已在运行：http://localhost:5189"
else
  echo "[codespaces] 启动工作台…"
  nohup npm start > /tmp/workbench.log 2>&1 &
  echo "[codespaces] 工作台已启动：http://localhost:5189（默认密码 admin123，首次登录后请改密码）"
fi
