# API 与数据约束

## 调用顺序

同源 JSON，所有个人数据响应均为 private, no-store。浏览器首次点击目标时创建匿名身份。服务端只认随机 Cookie 的摘要，公开 sessionId 不能读取个人报告。除 /pay 和创建会话外，写入还要求 X-Forma-Session 与 Cookie 所属会话匹配，防止前一标签页误写另一份数据。所有请求体上限 8192 字节。

| 方法和路径 | 请求 | 返回 |
|---|---|---|
| POST /api/sessions | `{}` | 新会话 201 和 HttpOnly Cookie，有效会话 200 复用，响应为 sessionId |
| GET /api/assessment | Cookie | 200，sessionId / answers / version / status / nextStep。nextStep 是前端从 0 开始的页序号，5 表示核对，COMPLETED 时读取报告 |
| PUT /api/assessment/steps/{1..5} | `{"baseVersion":0,"answers":{"goal":"lose"}}` | 200 返回更新后的进度。每次替换本步字段，版本递增 |
| POST /api/assessment/submit | `{"baseVersion":5}` | 首次提交 201，同一草稿版本重试 200，两者只返回 reportUrl。其他版本返回 409 |
| GET /api/reports/{sessionId} | 自己的 Cookie 或预置样例 ID | 200，按订阅投影；他人或未知 ID 返回 404 |
| POST /api/payment-intents | `{}` | 200，返回限定本次测评的 proof 和 expiresAt |
| POST /pay | `{}` 和 Authorization 头，格式为 Bearer 加临时凭证 | 200，仅返回 subscriptionStatus、activatedAt。无需 Cookie |
| DELETE /api/sessions/current | `{}` | 200，删除本会话、测评、报告和模拟权益，清除 Cookie |

完整命令行样例见 [replay.mjs](../scripts/replay.mjs)。

### 分步校验

| 步骤 | 字段 | 规则 |
|---|---|---|
| 1 | goal | lose、hold、gain |
| 2 | sex, age | f 或 m，年龄 20–78 整岁 |
| 3 | heightCm, weightKg | 120–220 cm、30–250 kg，各最多一位小数，当前 BMI 属于 [18.5,40)，当前方向至少有一个可选目标 |
| 4 | targetWeightKg | 30–250 kg，最多一位小数，符合当前身高、体重和目标方向 |
| 5 | activity | none、oneTwo、threeFour、fiveSeven 四个枚举 |

拒绝未知键、数值字符串、隐式转换和非有限数。减重目标较低、增重目标较高、维持目标相等，差值上限 20 kg，目标 BMI 至少 18.5，增重目标 BMI 小于 30。上述限制为演示范围。

按 0.1 kg 的刻度计算可选区间。第三步没有可选目标或第四步体重与方向不符时返回 422 INVALID_TARGET，草稿和版本不变。例如减重、120 cm、30 kg 无可选值，30.1 kg 则只有 30 kg 可选。单独回改方向允许暂时保留旧答案。若新方向无解，恢复位置 nextStep 为 2（身体数据）。提交时服务端仍复核所有字段。

身高和体重符合输入格式但当前 BMI 低于 18.5 或达到 40 时，前端只在当前标签页生成免费基础评估，不提交本次身体数据，不调用提交或支付接口。此前保存的草稿保持不变。范围内的维持目标提示也在本地计算，确认后仍按正常流程保存。

### 报告契约

免费可见 sessionId、goal、weightKg、targetWeightKg、activity、bmi、baseDate、subscriptionStatus 和 lockedFeatures。会员以 dailyKcal、targetDate、reviewDate 和 curve 替换 lockedFeatures。曲线为逐日的 day、kg 数组。第三方浏览器不能靠一个真实用户的公开标识获得输入或结果。固定样例使用无登录凭证的虚构用户，写接口不接受样例 ID 作为身份。

### 错误

统一返回 `{"error":{"code":"STALE","message":"记录已更新，请先核对最新进度。"}}`。400 为 JSON 解析失败，401 表示缺失或失效的会话，403 表示来源或支付凭证无效，404 为不可见资源，409 为步骤、状态或版本冲突，413 为请求体超限，415 为不支持的类型，422 为输入错误。内部错误返回 503 和可定位的 reference。日志不记录请求内容、Cookie 或支付凭证。

## 为什么保留四张表

[Schema 图](schema.svg) · [Prisma 模型](../prisma/schema.prisma) · [迁移 SQL](../prisma/migrations/20261221000000_initial/migration.sql)

1. User 区分身份和公开标识。Assessment 的唯一 userId 防止同身份多条草稿。没有有效 Cookie 的两个独立请求不能保证归并为同一人。
2. 身高保存整数毫米，体重用整数克。更新以 userId、DRAFT 和版本为条件，落库和递增在同一条语句完成。0 行表示冲突。读回后由用户决定如何处理，不能静默覆盖。
3. 提交基于读到的答案和版本计算，事务内条件冻结并写入 Report。任何一步失败均回滚。Report 主键即测评 ID。固定版本、基准日和逐日结果，查看和开通不触发重算。
4. Subscription 的用户唯一，来源也唯一，数据库额外用复合外键约束来源测评和用户的对应关系。凭证由服务端 HMAC 签发，包含固定用途、来源和截止时间。先验证，再在事务中按来源找到有效所有者，冲突跳过插入后核对归属与激活状态。模拟按钮允许用户为自己的已完成报告开通，不能用作真实收款证据。

## 演示模型 forma-v1.1

新报告在最后一步四舍五入。计算采用毫米、十分之一公斤和整数比例，避免浮点误差把恰好一半的值向下舍入。例如 200 cm、80.6 kg 对应 BMI 20.15，展示 20.2。已生成的 forma-v1 快照保留原结果。

- 体重公斤数除以身高米数的平方，展示一位小数。BMI 是筛查指标，参见 [CDC](https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html)。
- 静息能量采用 [Mifflin–St Jeor 简化式](https://www.sciencedirect.com/science/article/pii/S0002916523166986)。10 × kg + 6.25 × cm − 5 × 年龄，女性再减 161，男性加 5。乘以活动系数后按 10 kcal 取整，展示维持当前体重的每日摄入估算。活动水平概念参考 [NIDDK](https://www.niddk.nih.gov/bwp)。
- 活动天数对应的 1.4 / 1.5 / 1.6 / 1.7 系数为简化假设。日期取 UTC+8 提交日，加上按每周匀速 0.25 kg 推算的天数并向上取整。维持情景没有目标日，改用第 28 天回顾。摄入估算与日期情景独立。此处未建立代谢动力学模型，不提供医学诊断、节食方案或达标保证。

原型参考 [BetterMe 公开首屏](https://betterme-pilates.com/first-page-brand-palette?flow=2117) 与[官方说明](https://betterme.world/articles/betterme-quiz/)。本作从用户目标切入，只询问计算所需输入，先展示摘要，再由用户决定是否模拟解锁。
