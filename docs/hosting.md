# 独立前端入口

Forma 可以直接用 Next.js 运行。为降低访问者对原站域名的依赖，也可将预渲染首页、图片、脚本和样式放到 Netlify。浏览器只访问当前域名，Netlify Function 把测评和模拟支付请求交给固定的 Next.js 后端。两个入口共用 PostgreSQL，数据库连接串和签名密钥只保留在原后端。

## 发布

1. 用 Node 24 和 npm 安装依赖，执行 `npm ci`、`npm run build`、`node scripts/pack-web.mjs`。最后一条命令输出新的临时目录，目录内有 public、functions 和 netlify.toml。仅从该目录发布。使用自己的后端时，先替换 `hosting/netlify/functions/forma.mjs` 的固定上游地址。
2. 使用已登录的 Netlify CLI，在输出目录执行 `netlify deploy --dir public --functions functions --no-build --prod --site <自己的站点ID>`。需要能发布 Functions 的站点。单独上传 public 只能展示首页。
3. 从仓库目录执行 `node scripts/replay.mjs https://你的入口域名`。将环境变量 SMOKE_URL 设成同一个 HTTPS 地址，再执行 `node tests/browser.mjs`。两者分别覆盖真实 API 和 Chrome 操作。只在自己管理的测试站运行，使用虚构数据。
4. 用目标用户的网络再次验证首页资源、分步保存、刷新、支付前后字段和清除数据。确认通过后，再把入口写入文档和二维码。每次改动页面都需要重新打包发布。

## 权限与故障边界

- 入口仅接受项目用到的方法和路径。写请求先验证当前页来源，再以固定服务地址回源。仅传递业务所需的 Cookie、当前测评标识或支付凭证。响应禁止共享缓存。
- 浏览器按域名保存 Cookie。使用新域名会开启独立会话。需要继续旧草稿时回到原入口和原浏览器。公开样例可从两个入口查看。
- 后端或数据库不可用时，两个入口的业务请求都会受影响。若只有新入口异常，可改用原站。域名切换不会复制或重置数据库。
- `tests/entry.test.mjs` 使用模拟上游以验证请求边界。它不能代表公网连通性或真实数据库行为。真实读写应以部署后的回放和浏览器测试为准。
