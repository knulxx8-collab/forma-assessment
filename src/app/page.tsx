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
  targetGuide,
  bodyNotice,
  unavailable,
  type Draft,
  type Progress,
  type View,
} from '@/model'
import { Brand, Icon } from './icons'
import { Report } from './report'
import { BasicReport } from './basic-report'
import { restoreBasic, storeBasic, type BasicStage } from './basic-session'

type Modal = 'info' | 'sample' | 'pay' | 'reset' | 'conflict' | ''
type Values = Record<string, string>
const labels = ['目标', '基本资料', '身体数据', '目标体重', '运动频率']
const title = [
  '你想怎样调整体重？',
  '先填两项基本信息',
  '你的身高和体重是多少？',
  '想达到多少公斤？',
  '你通常每周运动几天？',
  '最后，核对一下',
]
const subtitle = [
  '先选个目标，看看你现在的体重和目标差多少。',
  '我们会用年龄和生理性别估算每天所需的热量。',
  '我们会计算你的身体质量指数（BMI）。',
  '',
  '想想最近几周，平均每周有几天在运动？快走、骑车也算。',
  '点任意一行就能修改。报告生成后，这些信息就不能再改了。',
]
const hints = ['看看从现在到目标需要多久', '看看维持体重每天需要多少热量', '选一个想达到的体重']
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
  const [basic, setBasic] = useState<BasicStage>(null)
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
      const local = restoreBasic(data)
      setBasic(local.stage)
      if (local.body) {
        enter(2, data.nextStep === 5)
        change({ heightCm: String(local.body.heightCm), weightKg: String(local.body.weightKg) })
      } else {
        enter(data.nextStep)
        if (!r && !local.stage && data.nextStep) tell('已恢复上次保存的进度。')
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) throw e
      setBasic(null)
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
      } else fail(e instanceof ApiError ? e.message : '连接中断或超时了。刚填的内容还在，请重试或刷新查看进度。')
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
          '请检查身高和体重，单位分别是 cm 和 kg，最多保留一位小数。',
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
  const guidance = i === 2 ? bodyNotice(body, d.goal) : null
  const basicResult = guidance?.blocked ? guidance : null
  function goBasic(stage: BasicStage) {
    if (!p || !basicResult) return
    storeBasic(p, body, stage)
    setBasic(stage)
    tell('')
    fail('')
    window.scrollTo(0, 0)
  }
  const range = i === 3 ? targetGuide(d) : null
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
            aria-describedby={k === 'targetWeightKg' ? 'target-feedback' : undefined}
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
      if (basicResult) return goBasic('result')
      if (impossible) return
      return save(body)
    }
    if (i === 3 && inputWarning) return
    if (i === 3) return save({ targetWeightKg: t })
    if (i === 4) return save({ activity: value('activity') })
    if (!p || i !== 5) return
    if (msg) {
      fail('请先检查目标体重和当前体重是否匹配。')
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
    !range || !value('targetWeightKg') ? ''
    : t === undefined || !Number.isFinite(t) ? '请输入数字，最多保留一位小数。'
    : t < range.min ? `最低可选 ${range.min} kg。${range.lower}`
    : t > range.max ? `最高可选 ${range.max} kg。${range.upper}`
    : conflict({ ...d, targetWeightKg: t })
  const atLimit = !range || range.min === range.max ? ''
    : t === range.min ? '已到下限。' + range.lower
    : t === range.max ? '已到上限。' + range.upper
    : ''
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
          {!basic && (
            <button className="pill" onClick={() => open('sample')}>
              样例报告 ↗
            </button>
          )}
        </nav>
      </header>
      <main className={active || basic ? 'report' : i ? 'form' : 'start'}>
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
          {basic ? (
            <BasicReport
              stage={basic}
              result={basicResult}
              body={body}
              onStage={goBasic}
              restart={() => open('reset')}
            />
          ) : active ? (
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
                  ? '你现在是 ' +
                    d.weightKg +
                    ' kg。' +
                    (hold
                      ? '四周后可以再看看体重有没有变化。'
                      : range?.min === range?.max
                        ? '这次只有一个体重可选。'
                        : '拖动滑块或直接输入。')
                  : subtitle[i]}
              </p>
              {msg && i !== 2 && i !== 3 && i !== 5 && (
                <p className="warn">目标体重需要调整。可以先继续填，最后核对时再改。</p>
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
                  className={i === 2 ? 'measurements' : undefined}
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
                      <p className="muted">体验时请用 20–78 岁成年人的虚构数据。结果不适用于孕期、哺乳期，也不能代替医生的建议。</p>
                    </>
                  )}
                  {i === 2 && (
                    <>
                      {field('heightCm', '身高', 'cm', '例如 168')}
                      {field('weightKg', '当前体重', 'kg', '例如 68')}
                      <p className="muted">身高 120–220 cm，体重 30–250 kg，最多一位小数。</p>
                      {(guidance || impossible) && (
                        <div className={guidance && !guidance.blocked && guidance.inRange ? 'note' : 'care'}>
                          <div role="status">
                            {guidance && <strong>{guidance.title}</strong>}
                            {guidance?.message || impossible}
                          </div>
                          {impossible && (
                            <div className="goal-fixes" role="group" aria-label="切换目标">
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
                          )}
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
                                选择 {range.min} kg
                              </button>
                            ) : (
                              <>
                                <div className="range">
                                  <button
                                    type="button"
                                    aria-label="减少"
                                    onClick={() => changeTarget((t || d.weightKg!) - 0.5)}
                                  >
                                    −
                                  </button>
                                  <div className="range-track">
                                    <input
                                      type="range"
                                      aria-label="调整目标体重"
                                      aria-describedby="target-feedback"
                                      min={range.min}
                                      max={range.max}
                                      step=".1"
                                      value={Math.min(range.max, Math.max(range.min, t || d.weightKg!))}
                                      onPointerUp={(e) => changeTarget(Number(e.currentTarget.value))}
                                      onKeyDown={(e) => {
                                        if (['Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && !value('targetWeightKg'))
                                          changeTarget(Number(e.currentTarget.value))
                                      }}
                                      onChange={(e) => changeTarget(Number(e.target.value))}
                                    />
                                    <div className="range-ends">
                                      <span>{range.min} kg</span>
                                      <span>{range.max} kg</span>
                                    </div>
                                  </div>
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
                            <details className="range-info">
                              <summary>{range.min === range.max ? '为什么只有这一个选项？' : '为什么是这个范围？'}</summary>
                              <p>这是测评的可选范围，不代表你应该达到的体重。</p>
                              {range.min === range.max ? (
                                <p>{range.lower}{range.upper}</p>
                              ) : (
                                <>
                                  <p><b>下限 {range.min} kg</b>　{range.lower}</p>
                                  <p><b>上限 {range.max} kg</b>　{range.upper}</p>
                                </>
                              )}
                            </details>
                          </>
                        )
                      )}
                      <div id="target-feedback" role="status" className={inputWarning ? 'warn' : 'note'}>
                        {inputWarning || atLimit ||
                          (delta
                            ? '比现在' + (delta > 0 ? '重' : '轻') + ' ' + Math.abs(delta) + ' kg。'
                            : hold
                              ? '体重会有波动，不必每天都刚好是 ' + d.weightKg + ' kg。'
                              : range?.min === range?.max
                                ? '点一下上面的体重就能选中。'
                                : '滑块每格 0.1 kg，加减号每次最多调 0.5 kg。')}
                      </div>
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
                    disabled={busy || !!impossible || (i === 3 && !hold && (!range || !value('targetWeightKg') || !!inputWarning))}
                  >
                    {busy
                      ? '正在保存…'
                      : basicResult
                        ? '查看我的基础评估'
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
                {basicResult
                  ? '本次身高和体重仅保留在当前标签页'
                  : i ? '每步确认后保存 · 同一浏览器可恢复' : '仅使用虚构数据 · 此浏览器可续填'}
              </div>
            </>
          )}
        </section>
      </main>
      <footer>
        <span>Forma　/　健康测评演示</span>
        {p && !sample && !basic && (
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
              sample: '想先看看哪份样例？',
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
                请只填虚构信息。每一步确认后，我们会把答案保存在演示数据库里，用匿名 Cookie
                识别这个浏览器。从开始测评算起，最多可续填 7 天。换设备、清除 Cookie 或演示数据库到期后，进度就无法恢复了。
              </p>
              <p>如果你看到的是免费基础评估，身高和体重只留在当前标签页，不会上传。完成后，这个浏览器会记住你已完成测评。</p>
              <p>重新测评会清除本次记录。模拟支付不会扣款。所有估算仅供体验，不能代替医生的建议。</p>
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
              <p>看看维持体重每天大约需要多少热量，以及体重变化曲线和关键日期。这次只解锁当前这份报告。</p>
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
              <p>{basic
                ? '将清除这次基础评估和之前保存的问卷进度，重新从第一步开始。'
                : '将删除本次测评、报告及模拟订阅，无法恢复。只读样例会保留。'}</p>
              <button
                className="btn primary ct"
                onClick={() =>
                  run(async () => {
                    await api('/api/sessions/current', 'DELETE', {}, ownerHeaders)
                    if (p) storeBasic(p, body, null)
                    setBasic(null)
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
              <p>你刚填的内容还在。读取最新进度后，这页还没保存的内容会被替换。</p>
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
