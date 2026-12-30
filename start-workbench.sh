#!/bin/bash
# AI Trade Workbench 本地启动脚本（小米版）
# 用法：在项目根目录执行 bash start-workbench.sh
# 停止：bash stop-workbench.sh，或按 Ctrl+C（前台运行时）
set -e
cd "$(dirname "$0")"
if [ ! -d node_modules ]; then
  echo "首次运行，先安装依赖（可能需要几分钟）..."
  npm install
fi
echo "正在启动：前端 http://localhost:5173 ，API http://localhost:5189"
echo "日志：dev.log；首次登录后请立即到 设置 → 账号安全 改密码"
npm run dev
