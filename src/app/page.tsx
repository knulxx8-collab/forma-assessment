'use client'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  goals,
  steps,
  days,
  activityCodes,
  demoIds,
  conflict,
  targetRange,
  unavailable,
  type Draft,
  type Progress,
  type View,
} from '@/model'
import { Brand, Icon } from './icons'
import { Report } from './report'

type Modal = 'info' | 'sample' | 'pay' | 'reset' | 'conflict' | ''
type Values = Record<string, string>
const labels = ['目标', '基本资料', '身体数据', '目标体重', '运动频率']
const title = [
  '你想怎样调整体重？',
  '先了解一下你',
  '从现在的你开始',
  '想达到多少公斤？',
  '你通常每周运动几天？',
  '最后，核对一下',
]
const subtitle = [
  '选一个目标，用五步了解你的身体数据和目标差距。',
  '年龄和生理性别用于能量估算。仅供虚构成人数据体验。',
  '我们会用身高和体重计算身体质量指数（BMI）。',
  '',
  '按最近几周的平均情况选择，快走、骑行等也可以计入。',
  '点击任意一行修改。生成后，本次报告将固定使用这组数据。',
]
const hints = ['看看从现在到目标需要多久', '了解维持当前体重的能量需求', '为体重增长设定阶段目标']
class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
async function api<T>(
  url: string,
  method = 'GET',
  body?: object,
  headers: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json()
  if (!res.ok) throw new ApiError(res.status, json.error?.message || '请稍后重试。')
  return json
}
function ModalBox({ children, title, close }: { children: ReactNode; title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label={title}
    >
      <div className="space">
        <h2>{title}</h2>
        <button className="round" aria-label="关闭" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function Page() {
  const [p, progress] = useState<Progress | null>(null)
  const [i, step] = useState(0),
    [editing, edit] = useState(false)
  const [vals, change] = useState<Values>({})
  const [error, fail] = useState(''),
    [busy, working] = useState(false)
  const [report, show] = useState<View | null>(null),
    [sample, demo] = useState<View | null>(null)
  const [modal, open] = useState<Modal>(''),
    [proof, ticket] = useState('')
  const [ready, init] = useState(false),
    [notice, tell] = useState('')
  const lock = useRef(false)
  const d = p?.answers || {},
    hold = d.goal === 'hold'
  const ownerHeaders = { 'x-forma-session': p?.sessionId || '' }
  const active = sample || report
  const msg = conflict(d)
  const readReport = (id: string) => api<View>('/api/reports/' + id)
  function enter(n: number, isEdit = false) {
    edit(isEdit)
    step(n)
    change({})
    fail('')
    tell('')
    window.scrollTo(0, 0)
  }
  async function refresh() {
    try {
      const data = await api<Progress>('/api/assessment')
      const r = data.status === 'COMPLETED' ? await readReport(data.sessionId) : null
      progress(data)
      show(r)
      demo(null)
      enter(data.nextStep)
      if (!r && data.nextStep) tell('已恢复上次保存的进度。')
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) throw e
      progress(null)
      show(null)
      demo(null)
      enter(0)
    }
    init(true)
  }
  async function run(job: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    working(true)
    fail('')
    tell('')
    try {
      await job()
    } catch (e) {
      if (e instanceof ApiError && [401, 409].includes(e.status)) {
        open('conflict')
      } else fail(e instanceof ApiError ? e.message : '连接中断或响应超时。输入仍在，请重试或刷新核实。')
    } finally {
      lock.current = false
      working(false)
    }
  }
  useEffect(() => {
    void run(refresh)
  }, [])
  useEffect(() => {
    if (error) document.getElementById('alert')?.scrollIntoView({ block: 'nearest' })
  }, [error])
  const close = () => {
    if (!lock.current) {
      open('')
      fail('')
      ticket('')
    }
  }
  async function save(fields: object, index = i) {
    const valid = steps[index].safeParse(fields)
    if (!valid.success) {
      fail(
        [
          '请选择目标。',
          '请选择生理性别并填写 20–78 之间的整数年龄。',
          '请核对身高、体重及单位。演示限 BMI 18.5 至 40（不含 40），最多一位小数。',
          '目标体重需在 30–250 kg 之间，最多一位小数。',
          '请选择运动频率。',
        ][index],
      )
      return
    }
    const sid = p?.sessionId ?? (await api<{ sessionId: string }>('/api/sessions', 'POST', {})).sessionId
    const data = await api<Progress>(
      '/api/assessment/steps/' + (index + 1),
      'PUT',
      { baseVersion: p?.version ?? 0, answers: valid.data },
      { 'x-forma-session': sid },
    )
    progress(data)
    if (i === 2 && index === 0) {
      tell('已切换为「' + goals[data.answers.goal!] + '」，请确认下方身体数据。')
      return
    }
    if (index === 0 && unavailable(data.answers)) {
      enter(2, editing)
      return
    }
    enter(editing ? 5 : i + 1)
  }
  function value(k: keyof Draft) {
    return vals[k] ?? String(d[k] ?? '')
  }
  function num(k: keyof Draft) {
    const v = value(k).trim()
    return /^(?:0|[1-9]\d*)(?:\.\d)?$/.test(v) ? Number(v) : NaN
  }
  const t = hold ? d.weightKg : num('targetWeightKg')
  const body = { heightCm: num('heightCm'), weightKg: num('weightKg') }
  const validBody = steps[2].safeParse(body).success
  const impossible = i === 2 && validBody ? unavailable({ ...body, goal: d.goal }) : ''
  const badBody =
    i === 2 &&
    !validBody &&
    value('heightCm') &&
    value('weightKg') &&
    body.heightCm >= 120 &&
    body.heightCm <= 220 &&
    body.weightKg >= 30 &&
    body.weightKg <= 250
  const range = targetRange(d)
  const delta = t && d.weightKg ? Number((t - d.weightKg).toFixed(1)) : 0
  function set(k: string, v: string) {
    change({ ...vals, [k]: v })
    fail('')
    tell('')
  }
  function field(k: keyof Draft, name: string, unit: string, hint: string) {
    return (
      <label className="field">
        {name}
        <span>
          <input
            type="text"
            inputMode={k === 'age' ? 'numeric' : 'decimal'}
            autoComplete="off"
            maxLength={10}
            aria-label={name}
            value={value(k)}
            placeholder={hint}
            onChange={(e) => set(k, e.target.value)}
          />
          <em>{unit}</em>
        </span>
      </label>
    )
  }
  async function next() {
    if (i === 1)
      return save({ sex: value('sex'), age: /^[1-9]\d*$/.test(value('age').trim()) ? num('age') : NaN })
    if (i === 2) {
      if (impossible || badBody) return
      return save(body)
    }
    if (i === 3 && inputWarning) return
    if (i === 3) return save({ targetWeightKg: t })
    if (i === 4) return save({ activity: value('activity') })
    if (!p || i !== 5) return
    if (msg) {
      fail('请先调整有冲突的字段。')
      return
    }
    await api('/api/assessment/submit', 'POST', { baseVersion: p.version }, ownerHeaders)
    show(await readReport(p.sessionId))
    window.scrollTo(0, 0)
  }
  function sampleReport(paid: boolean) {
    void run(async () => {
      demo(await readReport(demoIds[paid ? 1 : 0]))
      open('')
      window.scrollTo(0, 0)
    })
  }
  function buy() {
    void run(async () => {
      const { proof } = await api<{ proof: string }>('/api/payment-intents', 'POST', {}, ownerHeaders)
      ticket(proof)
      open('pay')
    })
  }
  function unlock() {
    void run(async () => {
      try {
        await api('/pay', 'POST', {}, { Authorization: 'Bearer ' + proof })
      } catch (e) {
        const v = await readReport(p!.sessionId)
        if (v.subscriptionStatus !== 'ACTIVE') throw e
      }
      show(await readReport(p!.sessionId))
      ticket('')
      open('')
      window.scrollTo(0, 0)
    })
  }
  const inputWarning =
    i !== 3 || hold || !value('targetWeightKg')
      ? ''
      : !steps[3].safeParse({ targetWeightKg: t }).success
        ? '请输入可选范围内的体重，最多一位小数。'
        : conflict({ ...d, targetWeightKg: t })
  const changeTarget = (v: number) =>
    range && set('targetWeightKg', String(Number(Math.min(range.max, Math.max(range.min, v)).toFixed(1))))
  const info = error ? (
    <div id="alert" className="warn" role="alert">
      {error}
    </div>
  ) : null
  return (
    <div className="frame" aria-busy={busy}>
      <header>
        <Brand />
        <nav>
          <button className="txt" onClick={() => open('info')} aria-label="关于测评">
            <Icon name="info" size={18} />
            <span className="infotext">关于测评</span>
          </button>
          <button className="pill" onClick={() => open('sample')}>
            样例报告 ↗
          </button>
        </nav>
      </header>
      <main className={active ? 'report' : i ? 'form' : 'start'}>
        <figure>
          <picture>
            <source media="(max-width:820px)" srcSet="/mobile.svg" />
            <img className="art" src="/forma.svg" alt="晨光下在湖边跑步的人" />
          </picture>
        </figure>
        <section className="panel" aria-label="健康测评">
          {!modal && info}
          {notice && (
            <div className="note" role="status">
              {notice}
            </div>
          )}
          {active ? (
            <Report
              key={active.sessionId + active.subscriptionStatus}
              data={active}
              sample={!!sample}
              buy={buy}
              swap={() => sampleReport(sample?.subscriptionStatus !== 'ACTIVE')}
              back={() => demo(null)}
            />
          ) : !ready ? (
            <button className="btn" disabled={busy} onClick={() => run(refresh)}>
              {error ? '重新连接' : '正在读取进度…'}
            </button>
          ) : (
            <>
              <div className="eyebrow">
                {i ? (
                  <button className="txt back" onClick={() => enter(editing ? 5 : i - 1)}>
                    <Icon name="right" size={16} />
                    {editing ? '返回核对' : '上一步'}
                  </button>
                ) : (
                  <span className="kicker">01　/　05</span>
                )}
                {i ? (
                  <span>{i === 5 ? '核对信息' : labels[i] + ' · 0' + (i + 1) + ' / 05'}</span>
                ) : (
                  <span className="clock">
                    <Icon name="time" size={16} />约 1 分钟
                  </span>
                )}
              </div>
              <div className="progress">
                {labels.map((x, k) => (
                  <i key={x} className={k <= i ? 'on' : ''} />
                ))}
              </div>
              <h1>{i === 3 && hold ? '保持现在的体重' : title[i]}</h1>
              <p className="lead">
                {i === 3
                  ? '当前体重为 ' +
                    d.weightKg +
                    ' kg。' +
                    (hold ? '确认维持，四周后再回顾。' : '直接输入，或拖动滑块调整。')
                  : subtitle[i]}
              </p>
              {msg && i !== 2 && i !== 3 && i !== 5 && (
                <p className="warn">目标体重待核对。可继续填写，提交前再修改。</p>
              )}
              {i === 0 ? (
                <div className="stack">
                  {(['lose', 'hold', 'gain'] as const).map((g, n) => (
                    <button
                      key={g}
                      className={'option ' + (d.goal === g ? 'active' : '')}
                      onClick={() => run(() => save({ goal: g }))}
                    >
                      <span className={'ic ' + ['orange', 'green', 'blue'][n]}>
                        <Icon name={g} size={25} />
                      </span>
                      <span>
                        <strong>{goals[g]}</strong>
                        <small>{hints[n]}</small>
                      </span>
                      <Icon name="right" size={19} />
                    </button>
                  ))}
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void run(next)
                  }}
                >
                  {i === 1 && (
                    <>
                      <div className="field">
                        生理性别
                        <div className="sex">
                          {['f', 'm'].map((s, n) => (
                            <button
                              key={s}
                              type="button"
                              aria-pressed={value('sex') === s}
                              className={value('sex') === s ? 'active' : ''}
                              onClick={() => set('sex', s)}
                            >
                              {n ? '男' : '女'}
                            </button>
                          ))}
                        </div>
                      </div>
                      {field('age', '年龄', '岁', '20–78')}
                      <p className="muted">仅供 20–78 岁虚构成人情景演示，不适用于孕期、哺乳期或医疗决策。</p>
                    </>
                  )}
                  {i === 2 && (
                    <>
                      {field('heightCm', '身高', 'cm', '例如 168')}
                      {field('weightKg', '当前体重', 'kg', '例如 68')}
                      <p className="muted">身高 120–220 cm，体重 30–250 kg，最多一位小数。</p>
                      {badBody && (
                        <div className="warn" role="status">
                          这组身高和体重超出当前 BMI 演示范围（18.5 至 40，不含 40）。请核对数值和单位。
                          {body.weightKg === 30 &&
                            d.goal === 'lose' &&
                            '30 kg 也是目标体重下限，无法再减重。'}
                        </div>
                      )}
                      {impossible && (
                        <div className="warn" role="status">
                          {impossible}
                          <div className="goal-fixes">
                            {(['hold', 'lose', 'gain'] as const)
                              .filter((goal) => goal !== d.goal && targetRange({ ...body, goal }))
                              .map((goal) => (
                                <button
                                  type="button"
                                  disabled={busy}
                                  key={goal}
                                  className="pill"
                                  onClick={() => run(() => save({ goal }, 0))}
                                >
                                  改为{goals[goal]}
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  {i === 3 && (
                    <>
                      {hold ? (
                        <div className="metric">
                          目标体重<strong>{d.weightKg} kg</strong>
                        </div>
                      ) : (
                        range && (
                          <>
                            {field('targetWeightKg', '目标体重', 'kg', '填写目标数值')}
                            {range.min === range.max ? (
                              <button type="button" className="pill" onClick={() => changeTarget(range.min)}>
                                使用唯一可选值 {range.min} kg
                              </button>
                            ) : (
                              <>
                                <p className="muted">
                                  可选范围 {range.min}–{range.max} kg，精确到 0.1 kg。
                                </p>
                                <div className="range">
                                  <button
                                    type="button"
                                    aria-label="减少"
                                    onClick={() => changeTarget((t || d.weightKg!) - 0.5)}
                                  >
                                    −
                                  </button>
                                  <input
                                    type="range"
                                    aria-label="调整目标体重"
                                    min={range.min}
                                    max={range.max}
                                    step=".1"
                                    value={Math.min(range.max, Math.max(range.min, t || d.weightKg!))}
                                    onChange={(e) => changeTarget(Number(e.target.value))}
                                  />
                                  <button
                                    type="button"
                                    aria-label="增加"
                                    onClick={() => changeTarget((t || d.weightKg!) + 0.5)}
                                  >
                                    +
                                  </button>
                                </div>
                              </>
                            )}
                          </>
                        )
                      )}
                      <div className={inputWarning ? 'warn' : 'note'}>
                        {inputWarning ||
                          (delta
                            ? '目标' + (delta > 0 ? '增加' : '减少') + ' ' + Math.abs(delta) + ' kg。'
                            : hold
                              ? '维持目标与当前体重一致。'
                              : '目标可精确到 0.1 kg。')}
                      </div>
                      <p className="muted">提交前仍可返回修改目标。</p>
                    </>
                  )}
                  {i === 4 && (
                    <div className="stack freq">
                      {days.map((label, n) => (
                        <button
                          type="button"
                          key={label}
                          className={'option ' + (value('activity') === activityCodes[n] ? 'active' : '')}
                          aria-pressed={value('activity') === activityCodes[n]}
                          onClick={() => set('activity', activityCodes[n])}
                        >
                          <strong>{label}</strong>
                          <span className="radio" />
                        </button>
                      ))}
                    </div>
                  )}
                  {i === 5 && (
                    <>
                      <div className="list">
                        {[
                          goals[d.goal!],
                          (d.sex === 'f' ? '女' : '男') + ' · ' + d.age + ' 岁',
                          d.heightCm + ' cm · ' + d.weightKg + ' kg',
                          d.targetWeightKg + ' kg',
                          days[activityCodes.indexOf(d.activity!)],
                        ].map((v, k) => (
                          <button key={k} type="button" onClick={() => enter(k, true)}>
                            {labels[k]}
                            <b>{v}</b>
                            <Icon name="edit" size={16} />
                          </button>
                        ))}
                      </div>
                      {msg && (
                        <div className="warn">
                          {msg}
                          <br />
                          <button
                            className="txt"
                            type="button"
                            onClick={() => enter(unavailable(d) ? 2 : 3, true)}
                          >
                            {unavailable(d) ? '核对身体数据或更换目标' : '修改目标体重'} →
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  <button
                    className="btn ct"
                    type="submit"
                    disabled={busy || !!impossible || !!badBody || (i === 3 && !!inputWarning)}
                  >
                    {busy
                      ? '正在保存…'
                      : editing
                        ? '保存并返回核对'
                        : i === 5
                          ? '生成我的报告'
                          : i === 4
                            ? '核对信息'
                            : '继续'}
                    <Icon name="arrow" />
                  </button>
                </form>
              )}
              <div className="privacy">
                <Icon name="lock" size={15} />
                {i ? '每步确认后保存 · 同一浏览器可恢复' : '仅使用虚构数据 · 此浏览器可续填'}
              </div>
            </>
          )}
        </section>
      </main>
      <footer>
        <span>Forma　/　健康测评演示</span>
        {p && !sample && (
          <button className="txt" onClick={() => open('reset')}>
            清除数据并重新测评
          </button>
        )}
      </footer>
      {modal && (
        <ModalBox
          close={close}
          title={
            {
              info: '关于这次测评',
              sample: '同一份数据，两种报告',
              pay: '解锁这份报告',
              reset: '清除这份测评？',
              conflict: '进度已变化',
            }[modal]
          }
        >
          {info}
          {modal === 'info' && (
            <>
              <p>
                请只用虚构资料。五步输入存入演示数据库，通过本浏览器的匿名 Cookie
                识别。体验站开放期间，首次创建后最多可恢复 7 天。清除 Cookie、换设备或演示库到期后无法恢复。
              </p>
              <p>可随时通过页脚清除当前会话的服务端记录。模拟支付不会扣款。估算不用于医疗决策。</p>
              <button className="btn ct" onClick={close}>
                知道了
              </button>
            </>
          )}
          {modal === 'sample' && (
            <>
              <p>虚构样例 · 28 岁，168 cm，68 → 63 kg。查看样例不改变自己的进度。</p>
              <div className="stack">
                <button className="btn" onClick={() => sampleReport(false)}>
                  免费摘要
                </button>
                <button className="btn primary" onClick={() => sampleReport(true)}>
                  完整报告
                </button>
              </div>
            </>
          )}
          {modal === 'pay' && (
            <>
              <p>查看每日维持摄入估算、阶段变化曲线和日期。只影响当前报告。</p>
              <div className="data">
                本次模拟支付<b>¥ 0.00</b>
              </div>
              <div className="stack">
                <button disabled={busy} className="btn primary" onClick={unlock}>
                  确认模拟支付 <Icon name="arrow" />
                </button>
                <button className="txt" onClick={close}>
                  保留免费摘要
                </button>
              </div>
              <details>
                <summary>开发者验证 · 复制 cURL</summary>
                <p>10 分钟内可重放，仅能解锁此报告。请勿分享。执行后刷新页面查看。</p>
                <textarea
                  className="proof"
                  readOnly
                  onFocus={(e) => e.target.select()}
                  value={
                    'curl -i -X POST "' +
                    window.location.origin +
                    '/pay" -H "Content-Type: application/json" -H "Authorization: Bearer ' +
                    proof +
                    '" -d "{}"'
                  }
                />
              </details>
            </>
          )}
          {modal === 'reset' && (
            <>
              <p>将删除本次测评、报告及模拟订阅，无法恢复。只读样例会保留。</p>
              <button
                className="btn primary ct"
                onClick={() =>
                  run(async () => {
                    await api('/api/sessions/current', 'DELETE', {}, ownerHeaders)
                    progress(null)
                    show(null)
                    open('')
                    enter(0)
                  })
                }
              >
                确认清除并重新开始
              </button>
            </>
          )}
          {modal === 'conflict' && (
            <>
              <p>本页输入还在。返回查看，或读取最新进度替换尚未保存的内容。</p>
              <div className="stack">
                <button
                  className="btn"
                  onClick={() =>
                    run(async () => {
                      await refresh()
                      open('')
                    })
                  }
                >
                  读取最新进度
                </button>
                <button className="txt" onClick={close}>
                  先查看本页
                </button>
              </div>
            </>
          )}
        </ModalBox>
      )}
    </div>
  )
}
