# AI Trade Workbench — 生产部署镜像
# 一个进程同时提供前端（vite build 产物）与 API（Express :5189），
# 数据存在 /app/data（挂卷后持久化，更新代码不丢数据）。

# ── 阶段 1：构建前端 ──────────────────────────────────
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ── 阶段 2：运行 ──────────────────────────────────────
FROM node:20-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY mcp ./mcp
COPY seeds ./seeds
COPY --from=build /app/dist ./dist
VOLUME ["/app/data"]
EXPOSE 5189
CMD ["node", "server/index.js"]
