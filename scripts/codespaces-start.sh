#!/bin/bash
# Codespaces 启动后自动构建并启动工作台（后台运行，端口 5189）。
# 数据在 codespace 的 ./data 里；codespace 休眠后重开即恢复。
set -e
cd "$(dirname "$0")/.."

# 补 OCR 语言数据：仓库因体积限制没带 tessdata，缺了就从官方源下载。
# PDF 识别靠这两个文件，缺了识别会直接报错；下载失败只警告，不拦启动。
downloaded_tessdata=""
for lang in eng chi_sim; do
  f="public/tessdata/${lang}.traineddata.gz"
  if [ ! -s "$f" ]; then
    echo "[codespaces] 下载 OCR 语言数据 ${lang}…"
    mkdir -p public/tessdata
    if curl -fsSL --retry 1 -o "$f" "https://tessdata.projectnaptha.com/4.0.0/${lang}.traineddata.gz"; then
      downloaded_tessdata=1
    else
      echo "[codespaces] 警告：${lang} 语言数据下载失败，PDF 识别将不可用"
      rm -f "$f"
    fi
  fi
done
# 已有构建产物时，刚下载的语言数据也要同步进 dist，否则页面仍拿不到。
if [ -n "$downloaded_tessdata" ] && [ -d dist ]; then
  mkdir -p dist/tessdata
  cp public/tessdata/*.traineddata.gz dist/tessdata/ 2>/dev/null || true
fi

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
