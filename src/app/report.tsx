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
      <h1>{hold ? '把现在作为起点' : '从 ' + w + ' 到 ' + t + ' kg'}</h1>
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
      {!paid ? (
        <div className="premium">
          <div className="space">
            <h2>{hold ? '未来四周，怎么回顾？' : '什么时候能接近目标？'}</h2>
            <Icon name="lock" />
          </div>
          <p>
            解锁{hold ? '四周维持曲线和回顾日期' : '目标日期和阶段变化曲线'}
            ，查看维持当前体重所需的每日能量估算。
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
            <div className="muted">{hold ? '四周后再次回顾。' : '假设每周变化 0.25 kg，仅作情景演示。'}</div>
          </div>
          <div className="timeline">
            <div className="space">
              <span className="muted">拖动查看进度</span>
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
            <span>每日维持摄入估算</span>
            <b>约 {r.dailyKcal} kcal</b>
          </div>
        </>
      )}
      <details>
        <summary>这些数字是怎么算的？</summary>
        <p>体重（kg）除以身高（m）的平方得到 BMI，只是一项筛查指标。</p>
        {paid && (
          <p>
            按 Mifflin–St Jeor
            公式估算静息能量，乘以按运动频率简化的活动系数。这是维持当前体重的估算。曲线基于独立的匀速假设，实际趋势会波动。
          </p>
        )}
      </details>
      <p className="muted">演示估算不作医疗建议，也不保证实际结果。</p>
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
