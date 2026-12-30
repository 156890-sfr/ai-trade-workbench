WhatsApp 接到工作台：接线说明（小米版）
==========================================

一句话：你的 WhatsApp -> WAHA（扫码登录）-> 自动推消息 -> 工作台自动登记进客户台账。

准备好的东西（都在这个 waha 文件夹里）：
- docker-compose.yml：WAHA 的启动配置，webhook 地址已经填好，直接指向工作台
- start-waha.bat：双击启动 WAHA
- 工作台 .env：密钥已经写好，和上面 webhook 地址里的是同一串，不用你再填

接线步骤（在装工作台的那台 Windows 电脑上）：
1. 装 Docker Desktop（https://www.docker.com/products/docker-desktop/），装完重启一次电脑。
2. 先启动工作台（start-workbench.bat），确认 http://localhost:5189 能打开。
3. 双击 waha 文件夹里的 start-waha.bat，等它说 WAHA is running。
4. 浏览器打开 http://localhost:3000 ，点 Start session（default），用你的 WhatsApp 扫屏幕上的二维码登录（和登录 WhatsApp 网页版一样）。
5. 扫完等状态变成 WORKING。从这一刻起，客户在 WhatsApp 上发消息，工作台的客户台账里就会自动多一条，不用手动录。

注意：
- 建议用单独的业务号扫码，不要用你天天聊天的主号。WAHA 不是 WhatsApp 官方接口，号有被封的风险，业务号被封了换一个就行，主号不要冒险。
- 电脑关了、WAHA 停了，消息就收不到了；想要 24 小时都收，得把 WAHA 和工作台放到一台一直开着的服务器上。
- 扫码登录后手机要保持联网（和 WhatsApp 网页版一个道理）。
- webhook 只在一个地方配（就是这个 docker-compose.yml），不要再去 WAHA 面板里重复配，否则一条消息会登记两次。

出问题先看：
- 工作台没启动：先双击 start-workbench.bat。
- 扫码后状态不是 WORKING：把 waha 容器重启一次（start-waha.bat 再双击一次会先停再起；或者 Docker Desktop 里点 Restart）。
- 消息没进台账：看工作台 data/inquiries.json 里有没有来源为 whatsapp 的记录；没有就是 WAHA 没推过来，检查上面两步。
