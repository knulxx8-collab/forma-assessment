import { useState } from 'react'
import { Icon } from './icons'
import { type View, days, goals, activityCodes } from '@/model'

export function Report({
  data: r,
  sample,
  buy,
  swap,
  back,
}: {
  data: View
  sample: boolean
  buy: () => void
  swap: () => void
  back: () => void
}) {
  const { weightKg: w, targetWeightKg: t } = r
  const paid = r.subscriptionStatus === 'ACTIVE'
  const hold = w === t
  const last = paid ? r.curve.length - 1 : 0
  const [day, set] = useState(last)
  const x = (i: number) => 35 + (298 * i) / last
  const y = (kg: number) => (hold ? 65 : 98 - (61 * (kg - Math.min(t, w))) / Math.abs(t - w))
  const date = (iso: string) => iso.replace(/^(\d+)-(\d+)-(\d+)$/, '$1 年 $2 月 $3 日')
  const line = paid ? r.curve.map((pt, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(pt.kg)).join('') : ''
  const viewDate = new Date(Date.parse(r.baseDate) + day * 86400000).toISOString().slice(0, 10)
  return (
    <>
      <div className="space">
        <span className="kicker">FORMA / {sample ? '样例报告' : '我的报告'}</span>
        <span className="tag">{paid ? '完整报告' : '免费摘要'}</span>
      </div>
      <h1>{hold ? '维持在 ' + w + ' kg' : '从 ' + w + ' 到 ' + t + ' kg'}</h1>
      <p className="lead">
        {goals[r.goal]} · {days[activityCodes.indexOf(r.activity)]} · {date(r.baseDate)}
      </p>
      <div className="metrics">
        <div className="metric">
          <span className="muted">当前 BMI</span>
          <strong>{r.bmi.toFixed(1)}</strong>
        </div>
        <div className="metric">
          <span className="muted">{hold ? '维持目标' : w > t ? '目标减少' : '目标增加'}</span>
          <strong>
            {hold ? w : Number(Math.abs(t - w).toFixed(1))} <span>kg</span>
          </strong>
        </div>
      </div>
      {hold && (
        <div className="note">
          <strong>四周后，怎么看体重变化？</strong>
          每周选一个固定的早晨，用同一台秤称重并记下来。四周后把记录放在一起，看看体重是上下波动，还是持续上升或下降。
        </div>
      )}
      {!paid ? (
        <div className="premium">
          <div className="space">
            <h2>{hold ? '维持体重每天需要多少热量？' : '大概多久能达到目标？'}</h2>
            <Icon name="lock" />
          </div>
          <p>
            {hold
              ? '完整报告里有每天所需的参考热量，还有四周的体重曲线和回顾日期。'
              : '完整报告会估算维持当前体重每天需要多少热量，并展示体重变化曲线和预计达标日期。'}
          </p>
          <button className="btn" onClick={sample ? swap : buy}>
            {sample ? '切换到完整样例' : '解锁完整报告'}
            <Icon name="arrow" />
          </button>
          <p className="muted">{sample ? '只读样例 · 不影响你的测评' : '模拟支付 · 无需绑卡，不会扣款'}</p>
        </div>
      ) : (
        <>
          <div className="graph">
            <div className="space">
              <h2>{hold ? '四周回顾日' : '预计目标日'}</h2>
              <b>{date((r.targetDate ?? r.reviewDate)!)}</b>
            </div>
            <svg viewBox="0 0 368 140" role="img" aria-label={last + ' 天体重情景'}>
              <defs>
                <linearGradient id="area" x2="0" y2="1">
                  <stop stopColor="#fed99f" stopOpacity=".26" />
                  <stop offset="1" stopColor="#fed99f" stopOpacity=".02" />
                </linearGradient>
              </defs>
              <path
                d="M35 37H333M35 68H333M35 98H333"
                stroke="white"
                strokeOpacity=".2"
                strokeDasharray="3 5"
              />
              <path d={line + 'V113H35Z'} fill="url(#area)" />
              <path d={line} stroke="#ffcb90" strokeWidth="3" fill="none" />
              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const i = Math.round(last * f)
                return (
                  <circle key={f} cx={x(i)} cy={y(r.curve[i].kg)} r="4" fill="#ffcb90" stroke="#163d3b" />
                )
              })}
              <circle cx={x(day)} cy={y(r.curve[day].kg)} r="7" fill="none" stroke="white" strokeWidth="2" />
              <g fontSize="14" fill="white" textAnchor="middle">
                <text x="35" y={y(w) - 13}>
                  {w} kg
                </text>
                <text x="333" y={y(t) - 13}>
                  {t} kg
                </text>
                <text x="35" y="135">
                  起点
                </text>
                <text x="333" y="135">
                  {last} 天
                </text>
              </g>
            </svg>
            <div className="muted">{hold ? '这条横线表示你的维持目标，实际体重会有波动。' : '这条曲线假设每周变化 0.25 kg，实际体重会有波动。'}</div>
          </div>
          <div className="timeline">
            <div className="space">
              <span className="muted">拖动查看每天的估算体重</span>
              <strong>
                {viewDate.slice(5)} · {r.curve[day].kg} kg
              </strong>
            </div>
            <input
              type="range"
              min={0}
              max={last}
              value={day}
              onChange={(e) => set(Number(e.target.value))}
              aria-label="查看各日体重情景"
            />
          </div>
          <div className="data">
            <span>维持体重每天所需热量</span>
            <b>约 {r.dailyKcal} kcal</b>
          </div>
        </>
      )}
      <details>
        <summary>这些数字是怎么算的？</summary>
        <p>把体重（kg）除以身高（m）的平方，就得到 BMI。它只能作为参考。</p>
        {paid && (
          <p>
            我们先用 Mifflin–St Jeor
            公式估算你在休息时消耗的热量，再根据运动频率做调整。算出来的是维持当前体重所需的每日热量。体重曲线是单独估算的。
          </p>
        )}
      </details>
      <p className="muted">以上估算仅供体验，实际结果因人而异，不能代替医生的建议。</p>
      {sample && (
        <div className="space">
          <button className="txt" onClick={back}>
            返回我的测评
          </button>
          <button className="txt" onClick={swap}>
            {paid ? '对照免费样例' : '对照完整样例'} <Icon name="arrow" size={16} />
          </button>
        </div>
      )}
    </>
  )
}
