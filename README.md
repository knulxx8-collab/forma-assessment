# Forma · 健康测评

[在线体验](https://forma-goal-check.netlify.app)　·　[免费报告 JSON](https://forma-goal-check.netlify.app/api/reports/9a6772c9-a2be-4335-96c9-683986514c11)　·　[已付费报告 JSON](https://forma-goal-check.netlify.app/api/reports/9a6772c9-a2be-4335-96c9-683986514c12)　·　[API 与数据模型](docs/API.md)　·　[AI 协作复盘](docs/AI.md)

[![Forma CI](https://github.com/knulxx8-collab/forma-assessment/actions/workflows/ci.yml/badge.svg)](https://github.com/knulxx8-collab/forma-assessment/actions/workflows/ci.yml)

填完五步，先看 BMI 和目标差距。模拟支付后，原报告增加日期、可拖动的体重变化曲线和每日维持能量估算。仅供虚构数据演示，没有真实扣款、自动续费或医疗服务。

主入口由 Netlify 提供，页面和 API 使用同一域名。[原站备用入口](https://forma-one-silk.vercel.app) 使用同一后端。请在一个入口内完成整次演示，不同域名之间不会共享匿名 Cookie。

## 两分钟验收

1. 打开网站选择减重，以 28 岁女性、168 cm、68 kg、目标 63 kg 为例。在运动频率页关闭页面，再用同一浏览器打开。前四步应当保留。
2. 选择每周 3–4 天，核对时把目标改为增重。原目标体重保留，页面提示冲突。改为 70 kg 就能提交，也可以恢复减重与 63 kg。
3. 提交后记录报告接口响应。先取消解锁，确认只看到摘要。再次点击解锁，可在弹窗确认模拟支付，或展开「开发者验证」复制当前测评的 cURL。
4. 重新获取同一个报告，核对会员状态、摄入量、日期与曲线。刷新后依然解锁。页脚可清除当前会话的服务端记录。
5. 右上角的两份虚构样例固定使用相同的输入、基准日和算法。它们只读，不影响你的个人流程。

| 样例 | sessionId | 返回 |
| --- | --- | --- |
| 免费 | `9a6772c9-a2be-4335-96c9-683986514c11` | BMI 24.1，目标相差 5 kg |
| 已支付 | `9a6772c9-a2be-4335-96c9-683986514c12` | 另含 2290 kcal/日、2027-05-10 和 141 个逐日点 |

### 重放 POST /pay

页面弹窗可直接复制带有效凭证的完整命令。也可将凭证填入以下 Bash 示例。Windows PowerShell 用户可把弹窗命令开头的 curl 换成 curl.exe。不要公开自己的 Cookie 或临时凭证。

```bash
BASE=https://forma-goal-check.netlify.app
read -rs -p "Payment proof: " PAY_PROOF
for i in 1 2; do
  curl -i -X POST "$BASE/pay" -H "Content-Type: application/json" \
    -H "Authorization: Bearer $PAY_PROOF" -d '{}'
done
unset PAY_PROOF
```

两次有效回调都应返回 200 和同一个 activatedAt，回调不返回报告。回到原浏览器刷新验证权益。凭证只针对当前测评，有效期 10 分钟，过期后重新领取。若要不依赖浏览器跑完全程，执行 `node scripts/replay.mjs https://forma-goal-check.netlify.app`。脚本只创建并在结束时清理自己的虚构测评，不使用已有的用户记录。

## 本地启动与测试

需要 Node.js 22.13+，推荐 Node 24、npm 和桌面 Google Chrome。使用支持的 Windows、Linux 或 macOS 普通用户环境。测试依赖本地可执行的 PostgreSQL，安装时请允许官方平台依赖的安装脚本。无需手工创建数据库，也无需 Docker。

```bash
npm ci
npm test
npm run demo
```

- `npm test` 在随机本机端口启动独立的 PostgreSQL 17.12，应用 Prisma 迁移、写入两份样例、运行算法测试、构建 Next.js 生产包，然后跑 HTTP 集成和浏览器测试。它覆盖数据库连接变量，不会向外部数据库写测试数据。预期日志里有一条刻意触发报告冲突的服务端错误，测试会验证事务没有留下半成品。
- `npm run demo` 使用单独的持久化本地库。访问 [本地站点](http://127.0.0.1:3000)。首次启动自动构建，修改源码后先执行 `npm run build`。不要在同一个目录并行启动多个构建。
- 本机演示数据位于被忽略的 .runtime 目录，Windows 非 ASCII 路径改用系统临时目录下的项目专属目录。服务仅监听回环地址。更换演示进程会轮换本机模拟支付密钥。
- 持久托管或热更新开发使用独立 PostgreSQL。按 [.env.example](.env.example) 配置进程环境变量，PAY_SECRET 用至少 32 个随机字节生成。可用 DIRECT_URL 指定迁移连接。先运行 `npm run setup`，然后 `npm run dev`，开发时访问 http://127.0.0.1:3000。云端使用 HTTPS，APP_ORIGIN 可省略或显式设为实际站点源。勿将环境变量提交到仓库。
- Vercel 使用 Next.js 预设，构建命令为 `npm run build`。线上部署需独立执行迁移和样例初始化，运行时注入 DATABASE_URL 与 PAY_SECRET。演示站使用限额托管资源，长期可用性以托管环境为准。

### 可选 · 测评转化率

对已初始化的数据库，在终端设置只读连接 `DATABASE_URL`，运行 `npm run funnel`（首次安装依赖后先运行 `npm run generate`）。命令汇总五步保存、生成报告和模拟解锁的份数，显示相对上一步和首次保存目标的转化率。

例如，[集成测试](tests/http.test.ts)中有 3 份测评保存了目标，2 份填完五步，1 份生成报告。从填完到出报告的转化率为 50%，从开始到出报告为 33.3%。

统计排除固定样例、空草稿和过期会话。回改与支付重放不会重复计数。这里只能看到当前有效记录，无法统计只访问首页的人，也不能据此断定用户已经放弃。

## 工程结构

浏览器 → Netlify 页面与同源函数 → Next.js Route Handlers → 业务事务 → Prisma → PostgreSQL。原站可直接访问 Next.js，两个入口共用一套报告与订阅逻辑。

| 位置 | 职责 |
| --- | --- |
| src/app | 五步测评、样例、报告、模拟解锁与两组 HTTP 路由 |
| hosting/netlify/functions、scripts/pack-web.mjs | [可选的独立前端入口](docs/hosting.md)，静态页面与同源 API 转发 |
| src/model.ts | 输入契约与页面类型 |
| src/server | 匿名身份、计算、条件更新、报告投影、签名和激活 |
| prisma | 数据模型和数据库约束迁移 |
| tests | 算法、真库 HTTP、桌面和手机窗口验证 |

![四表核心关系](docs/schema.svg)

## 测试为何这样选

| 风险 | 覆盖 |
| --- | --- |
| 更换访问域名后丢失会话或暴露额外请求头 | 3 组入口测试覆盖路由与来源限制、请求大小、Cookie、授权头、错误处理和禁止缓存。浏览器另检查首页资源与支付命令使用当前域名 |
| 非法输入或数值舍入改变估算 | 13 组算法测试覆盖公式、日期、维持、增重、舍入中点、缺失、极值、类型和不合理目标。HTTP 另测错误 JSON、体积、额外字段和数值注入 |
| 合法的身体数据未必存在可选目标 | 减重时输入 120 cm、30 kg，当步提示无可选值，可改为维持并保留输入。改为 30.1 kg 时有唯一目标 30 kg。服务端验证失败不更新版本 |
| 两页同时改动或回退修改 | 版本冲突、乱序、重复写、目标回改、迟到写与提交竞争、冻结后拒写。同一版本提交可重放，旧页提交返回 409 |
| 中途失败留下错误完成状态 | 在隔离库制造报告主键冲突，确认版本和草稿状态回滚，再验证重试 |
| 免费或其他身份拿到会员字段 | 免费 JSON 缺失受保护字段、匿名和其他会话 404、样例标识无法冒充 Cookie |
| 支付回调重复或被改动 | 伪造、过期、重复领取、并发重放、唯一订阅、删除后拒绝旧凭证 |
| 页面与服务端行为不一致 | Playwright 在 1366×768 和 390×844 验证请求未发出、写入后回包丢失、仅带 Cookie 的新环境恢复、回改、支付按钮或命令重放、完整报告再读和清除 |

未覆盖真实支付机构、跨设备恢复、手机真机和 Safari、生产级流量压力、长时间可用性及临床有效性。原因是本版只提供匿名单端流程、模拟支付和有限演示模型。并发用例检查具体不变量，不是吞吐量基准。

**隐私与限制**　使用随机匿名 Cookie，最多 7 天。服务拒绝过期访问，创建新用户时清理过期记录。主动清除会级联删除数据库记录，单独清除浏览器 Cookie 不能立即删除远端数据。公共演示请勿填写真实个人健康数据。
