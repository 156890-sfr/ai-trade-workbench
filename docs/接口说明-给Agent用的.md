# 接口说明：Agent 怎么接进工作台

这篇写的是工作台对外提供的、Agent 能直接接的接口（地址、鉴权、工具）。Hermes Agent、别的 Agent、你自己的脚本，都按下面接。

**先说清楚**：下面这些地址现在是 `127.0.0.1`（本机），只在工作台跑的那台机器上能通。部署到云服务器后，把 `127.0.0.1:端口` 换成你的域名（走 Nginx + HTTPS），别的都不变。没部署之前，外面连不进来——这就是你现在“只能看到页面、接不进来”的原因，不是缺一个按钮，是缺那台服务器。

## 一、工作台网页（你平时打开用的）

| 部署方式 | 地址 |
|---|---|
| 本机 | http://127.0.0.1:5173 |
| 云服务器 | https://你的域名 |

登录密码：`admin123`（默认，正式用之前去「设置 → 账号安全」改掉）。里面「AI 助手」页有「🔌 连接 Agent」按钮，点一下做握手：先测 Hermes 网关通不通，再让 Agent 报出它能用的工作台工具，工具对上了才算接进来。

## 二、MCP 接口（Agent 操作工作台的正路）

Hermes 启动时通过 MCP 客户端连这个接口，20 个工具自动变成 `mcp_workbench_*`。

| 部署方式 | 地址 | 鉴权 |
|---|---|---|
| 本机 stdio（推荐，Hermes 自己拉起） | `node <工作台目录>/mcp/server.mjs` | 不用 Key（本机进程） |
| 本机 HTTP | `http://127.0.0.1:5192/mcp`（先跑 `npm run mcp:http`） | 请求头 `x-api-key: <MCP_API_KEY>`，Key 在工作台 `.env` 里 |
| 云服务器 | `https://你的域名/mcp` | 同上，`x-api-key` |

20 个工具：`list_clients`、`get_client`、`list_inquiries`、`get_inquiry`、`list_quotes`、`get_quote`、`list_products`、`auto_grade_inquiries`、`today_todos`、`due_followups`、`list_prompts`、`get_prompt`、`weekly_stats`、`grade_inquiry`、`log_followup`、`add_todo`、`create_client`、`create_quote`、`create_product`、`import_products`。

写操作的规矩（写死在接口里）：价格、MOQ、交期、贸易术语只以你给的为准，没给就问、不许编；单价 0 表示待定；写之前 Agent 必须先复述、等你确认。

Hermes 那边的配置（`~/.hermes/config.yaml`）：

```yaml
mcp_servers:
  workbench:
    command: node
    args: ["<工作台目录>/mcp/server.mjs"]
    cwd: "<工作台目录>"
```

或 HTTP 版：

```yaml
mcp_servers:
  workbench:
    url: "https://你的域名/mcp"
    headers:
      x-api-key: "你的 MCP_API_KEY"
```

## 三、Hermes 网关（工作台「AI 助手」页连它对话）

| 项目 | 内容 |
|---|---|
| 地址（本机） | `http://127.0.0.1:8642/v1` |
| 地址（云服务器） | Hermes 和工作台装同一台机器，地址不变（工作台服务端在本机调它）；你不需要从浏览器直接连它 |
| 对话 | `POST /v1/chat/completions`（OpenAI 兼容格式） |
| 列模型 | `GET /v1/models` |
| 健康检查 | `GET /health` |
| 鉴权 | 请求头 `Authorization: Bearer <API_SERVER_KEY>`（`~/.hermes/.env` 里的 `API_SERVER_KEY`） |

工作台「设置 → Hermes Agent 接入」填的就是这三样：网关地址、API Key、模型（留空用网关的第一个模型）。Key 只存在工作台服务端，不进浏览器。

## 四、飞书机器人（工作台往飞书推新询盘）

飞书群里加自定义机器人，拿到 webhook 地址（以 `https://open.feishu.cn/open-apis/bot/v2/hook/` 开头），贴到工作台「设置 → 飞书机器人」。之后有新询盘，工作台自动 POST 一条文字消息到群里：

```json
{ "msg_type": "text", "content": { "text": "【外贸工作台】新询盘\n客户：…\n国家：…　产品：…\n等级：…　来源：…\n内容：…\n去工作台「询盘池」查看并回复。" } }
```

反过来（在飞书里发指令指挥工作台）现在还做不到：飞书的服务器要能调到工作台的接口，得等云服务器部署好、有了公网地址，再给飞书配事件订阅。

## 五、部署好之后你手里有的东西

- 工作台地址：`https://你的域名`（浏览器打开就用，手机也能开）
- MCP 地址：`https://你的域名/mcp` + 一把 `MCP_API_KEY`（给 Hermes 或别的 Agent 用）
- Hermes 网关：装在同一台服务器上，工作台自己连它，你不用管地址
- 飞书 webhook：新询盘自动推群

## 六、换成 Harbor：不用 Hermes，Harbor 直接当你的 Agent

Hermes 是备选，Harbor 本来就能当这个 Agent——工作台的 20 个 MCP 工具就是给 Harbor 用的，不用装网关、不用模型 Key。

他在工作台「AI 助手」页（Harbor 模式）里发消息，消息存在服务端的 Harbor 收件箱里：

| 接口 | 用途 |
|---|---|
| `GET /api/agent/inbox`（要登录） | 读收件箱的全部消息（用户发的 + Harbor 回的） |
| `POST /api/agent/inbox`（要登录） | 发一条消息进收件箱：`{ "content": "…" }`，状态为 `new`（待处理） |
| `POST /api/agent/inbox/reply`（要登录） | Harbor 回一条：`{ "content": "…" }`，同时把未读的用户消息标成已读 |

Harbor 读收件箱的办法有两个：① 他在聊天里跟 Harbor 说一声，Harbor 马上来看（立刻，不用等）；② 批一个每 30 分钟的静默检查，有新消息才动手、才回话，没消息什么都不做。回话写回收件箱（部署版工作台的「AI 助手」页里能看到），同时在聊天里跟他说一声结果——因为正式工作台没部署上云之前，他在浏览器里还打不开，只能在聊天里看到结果。
