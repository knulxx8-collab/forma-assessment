import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const base = process.env.SMOKE_URL || process.env.APP_ORIGIN
if (!/^https:\/\//.test(base) && !base.startsWith('http://127.0.0.1:')) throw Error('Invalid test site')
const external = !!process.env.SMOKE_URL
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  headless: true,
  ...(external && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}),
})
try {
  for (const [width, height] of external
    ? [[390, 844]]
    : [
        [1366, 768],
        [390, 844],
      ]) {
    const ctx = await browser.newContext({ viewport: { width, height } })
    const p = await ctx.newPage(),
      errors = []
    p.setDefaultTimeout(external ? 30000 : 9000)
    p.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => p.getByRole('button', { name }).first().click()
    const see = (text) => p.getByText(text, { exact: false }).first().waitFor()
    const field = (name, n) => p.getByRole('textbox', { name, exact: true }).fill(String(n))
    const bounds = async () =>
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.goto(base)
    await see('你想怎样调整体重')
    assert.equal(new URL(p.url()).origin, new URL(base).origin)
    assert.deepEqual(
      await p.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((entry) => new URL(entry.name))
          .filter((url) => /^https?:$/.test(url.protocol) && url.origin !== location.origin)
          .map((url) => url.hostname),
      ),
      [],
    )
    await bounds()
    await button('减轻体重')
    await button('女')
    await field('年龄', 28)
    await button('继续')
    await field('身高', 120)
    await field('当前体重', 30)
    await see('当前体重已是演示下限')
    assert.ok(await p.getByRole('button', { name: '继续' }).isDisabled())
    if (!external) {
      await button('改为维持体重')
      await see('已切换为「维持体重」')
      assert.equal(await p.getByRole('textbox', { name: '当前体重' }).inputValue(), '30')
      await button('继续')
      await see('保持现在的体重')
      await button('上一步')
      await button('上一步')
      await button('上一步')
      await button('减轻体重')
      await see('当前体重已是演示下限')
      await field('当前体重', 30.1)
      await button('继续')
      await button('使用唯一可选值')
      assert.equal(await p.getByRole('textbox', { name: '目标体重' }).inputValue(), '30')
      await button('上一步')
    }
    await field('身高', 168)
    await field('当前体重', 68)
    if (!external) {
      await p.route('**/api/assessment/steps/3', (route) => route.abort(), { times: 1 })
      await button('继续')
      await see('连接中断')
      assert.equal(await p.getByRole('textbox', { name: '当前体重' }).inputValue(), '68')
      // Let the server commit, then lose only the response on the way back.
      await p.route(
        '**/api/assessment/steps/3',
        async (route) => {
          await route.fetch()
          await route.abort()
        },
        { times: 1 },
      )
      const saved = p.waitForEvent('requestfailed', (req) => req.url().endsWith('/steps/3'))
      await button('继续')
      await saved
      await see('连接中断')
      const latest = await ctx.request.get(base + '/api/assessment')
      assert.equal(latest.status(), 200)
      const draft = await latest.json()
      assert.equal(draft.version, 7)
      assert.equal(draft.answers.weightKg, 68)
      const retry = p.waitForResponse((res) => res.url().endsWith('/steps/3'))
      await button('继续')
      assert.equal((await retry).status(), 409)
      await see('进度已变化')
      await button('读取最新进度')
    } else {
      await button('继续')
    }
    await see('可选范围 52.3–67.9 kg')
    await field('目标体重', 70)
    assert.ok(await p.getByRole('button', { name: '继续' }).isDisabled())
    await field('目标体重', 63)
    await button('继续')
    await see('通常每周')
    await p.reload()
    await see('通常每周')
    if (!external) {
      // No origin storage, history or page state. Only the anonymous identity is carried over.
      const fresh = await browser.newContext({ storageState: { cookies: await ctx.cookies(), origins: [] } })
      try {
        const tab = await fresh.newPage()
        const read = tab.waitForResponse((res) => res.url().endsWith('/api/assessment'))
        await tab.goto(base)
        const response = await read
        assert.equal(response.status(), 200)
        const restored = await response.json()
        assert.equal(restored.nextStep, 4)
        assert.equal(restored.answers.targetWeightKg, 63)
        await tab.getByText('通常每周', { exact: false }).first().waitFor({ timeout: 9000 })
      } finally {
        await fresh.close()
      }
    }
    await button('每周 3–4 天')
    await button('核对信息')
    await see('最后，核对一下')
    if (!external) {
      await button('减轻体重')
      await button('增加体重')
      await see('增重目标需高于')
      await button('增加体重')
      await button('减轻体重')
    }
    await button('生成我的报告')
    await see('免费摘要')
    await bounds()
    const state = await (await ctx.request.get(base + '/api/assessment')).json()
    const report = base + '/api/reports/' + state.sessionId
    const anon = await browser.newContext()
    assert.equal((await anon.request.get(report)).status(), 404)
    await anon.close()
    const data = await (await ctx.request.get(report)).json()
    assert.equal(data.subscriptionStatus, 'INACTIVE')
    assert.equal(data.bmi, 24.1)
    for (const k of ['curve', 'dailyKcal', 'targetDate']) assert(!(k in data))
    assert(!(await p.locator('body').innerText()).includes('2290'))
    await button('解锁完整报告')
    await button('保留免费摘要')
    await button('解锁完整报告')
    const developer = p.locator('summary').filter({ hasText: '开发者验证' })
    await developer.click()
    const cmd = await p.locator('textarea').inputValue()
    assert.ok(cmd.includes(new URL('/pay', base).href), 'Payment example must use the current origin')
    if (width === 1366) {
      const auth = cmd.match(/Authorization: (Bearer [^"]+)/)[1]
      for (let n = 0; n < 2; n++)
        assert.equal(
          (await ctx.request.post(base + '/pay', { data: {}, headers: { Authorization: auth } })).status(),
          200,
        )
      await p.reload()
    } else {
      await developer.click()
      await button('确认模拟支付')
    }
    await see('2290')
    await p.reload()
    await see('2290')
    await bounds()
    const paid = await (await ctx.request.get(report)).json()
    assert.equal(paid.curve.length, 141)
    assert.equal(paid.subscriptionStatus, 'ACTIVE')
    await button('样例报告')
    await button('免费摘要')
    await button('切换到完整样例')
    await see('2290')
    await button('返回我的测评')
    await button('清除数据')
    await button('确认清除')
    await see('你想怎样调整体重')
    assert.deepEqual(errors, [])
    await ctx.close()
    console.log('Browser', width, 'x', height, 'PASS: recover, locked, payment, reload, sample, erase')
  }
} finally {
  await browser.close()
}
