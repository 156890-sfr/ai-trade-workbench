# Hermes Agent 接入工作台：完整方案

目标：在工作台里加一个「AI 助手」页，你直接在后台跟 Hermes Agent 对话，它用工作台的 20 个工具帮你干活（查客户、询盘、报价、任务；分级、记跟进、生成报价单）。

## 一、Hermes Agent 是什么

Nous Research 的开源 Agent（hermesagent.com），带持久记忆、40+ 内置工具（终端、文件、网页等）、可扩展技能。
关键两点，都是官方自带的功能：

1. **内置 MCP 客户端**：启动时读 `~/.hermes/config.yaml` 里的 `mcp_servers`，连上 MCP 服务、发现工具，注册成 `mcp_{服务名}_{工具名}`，Agent 可以直接调用。
2. **内置 API 服务**：`~/.hermes/.env` 里开 `API_SERVER_ENABLED=true`，跑 `hermes gateway`，就在 `http://127.0.0.1:8642/v1` 上提供 OpenAI 兼容接口（`POST /v1/chat/completions`、`GET /v1/models`、`GET /health`），任何能调 OpenAI 接口的前端都能连。

工作台这边已经接好了另一头：左侧导航「AI 助手」页 +「设置 → Hermes Agent 接入」（网关地址、API Key、模型）。对话由工作台服务端转发给 Hermes，Key 只存在工作台服务端，不进浏览器。

## 二、三件东西必须在同一台机器上——推荐云服务器

Hermes 网关只监听本机（127.0.0.1），工作台和 MCP 也在同一台机器上跑，所以三件套要装在一起：

| 东西 | 跑在哪 | 端口 |
|---|---|---|
| 外贸工作台（前端+API） | 同一台机器 | 5173 / 5189 |
| MCP 接口（HTTP 版） | 同一台机器 | 5192 |
| Hermes Agent 网关 | 同一台机器 | 8642 |

**这台机器首选云服务器**（你 2026-12-30 定的方向）：租一台 Linux VPS（Ubuntu 24.04，2 核 4G 就够——模型走 API，不用 GPU），三件套全装上去，再用 Nginx + HTTPS（域名 + 免费证书）对外，你在任何浏览器打开域名就能用。好处：24 小时开着，不用你电脑一直开；手机也能打开；WhatsApp 桥搬过去也能 24 小时收消息；systemd 托管进程，不会像现在这样每 5 分钟死一次。

也可以装在你自己的 Windows 电脑上（Hermes 安装脚本不支持原生 Windows，用 WSL2），但电脑关机就全停，而且本地部署目前是你叫停的状态。

**现在还没法在 Harbor 这边替你跑通**：工作台现在跑在 Harbor 的服务器上，Hermes 必须跟它装在同一台机器上，Harbor 的机器每 5 分钟清理一次 agent 启动的进程，网关在上面活不住。等云服务器租好，三件套装上去，这条线才真正通。

## 三、Hermes 那边四步

### 1. 安装（macOS / Linux / WSL2，Windows 原生不支持，用 WSL2）

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
hermes --version
```

### 2. 配模型

```bash
hermes model
```

按向导选服务商：Nous Portal（订阅，一次配好模型+工具网关），或 Custom Endpoint（任何 OpenAI 兼容接口 + Key）。没有模型 Key，网关能启动但聊不了天。

### 3. 把工作台 MCP 接进来（`~/.hermes/config.yaml`）

二选一。推荐 stdio（不用暴露端口，Hermes 启动时自己拉起 MCP 服务）：

```yaml
mcp_servers:
  workbench:
    command: node
    args: ["C:\\AI-Trade-Workbench\\mcp\\server.mjs"]
    cwd: "C:\\AI-Trade-Workbench"
```

或 HTTP（工作台先跑 `npm run mcp:http`，接口在 `http://127.0.0.1:5192/mcp`，Key 在工作台 `.env` 的 `MCP_API_KEY`）：

```yaml
mcp_servers:
  workbench:
    url: "http://127.0.0.1:5192/mcp"
    headers:
      x-api-key: "你的 MCP_API_KEY"
```

装好 MCP 依赖（`pip install mcp`，或装 Hermes 时选 `all`）。重启 Hermes，工具自动发现，名字是 `mcp_workbench_list_clients`、`mcp_workbench_create_quote` 这样的 20 个（完整清单见 `docs/AI-接入说明.md`）。

### 4. 开 API 服务（`~/.hermes/.env`）

```env
API_SERVER_ENABLED=true
API_SERVER_KEY=你自己定一个长随机串
```

```bash
hermes gateway
# 看到 [API Server] API server listening on http://127.0.0.1:8642 就是起来了
curl http://127.0.0.1:8642/health
```

## 四、工作台这边两步

1. 「设置 → Hermes Agent 接入」：网关地址填 `http://127.0.0.1:8642/v1`，API Key 填上面 `API_SERVER_KEY` 的值，模型留空（用网关的第一个模型）或填模型名，点「测试连接」，看到“已接通”就行。
2. 左导航「AI 助手」：直接打字聊。比如“帮我给 Miller Sports 生成一张报价单：500 套 2026/27 利物浦主场球迷版，单价 12 美元，CIF 洛杉矶”——Hermes 会先复述一遍请你确认，确认后生成，告诉你编号和合计。

## 五、规矩（已经写死在两边）

- 单价、MOQ、交期、贸易术语一律以你给的为准，没给 Hermes 必须问你，不许编；单价 0 表示“待定”。
- 写操作（分级、建客户、生成报价、记跟进、建待办）之前，Hermes 必须先复述、等你确认再动——工作台的系统提示词和 MCP 的指令里都写了这一条。
- 默认只开报价单一种；报价生成后在「单证」页能看到同一条记录（QT- 开头）。

## 六、安全提醒

- Hermes 的 API 服务能调它的全部工具，**包括终端命令**。默认只绑 127.0.0.1（本机），不要改成 0.0.0.0；`API_SERVER_KEY` 一定要设、不要发给别人。
- 工作台的 MCP Key（`MCP_API_KEY`）和 Hermes 的 API Key 是两把不同的钥匙，别混用，别写进聊天记录。
- 预览页（muse.ai 静态演示页）接不了 Hermes：它是静态页，没有服务端转发，也连不上你电脑上的网关。要用 AI 助手，一定用正式工作台（本地部署版）。
