import { useEffect, useRef } from 'react'
import type { BasicStage, Body } from './basic-session'
import { Icon } from './icons'

export function BasicReport({
  stage, result, body, onStage, restart,
}: {
  stage: NonNullable<BasicStage>
  result: { low: boolean; bmiLabel: string } | null
  body: Body
  onStage: (stage: BasicStage) => void
  restart: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [stage])

  if (stage === 'done' || !result) {
    return (
      <div className="basic-finish">
        <span className="ic green"><Icon name="check" size={28} /></span>
        <h1 ref={heading} tabIndex={-1}>基础测评已完成</h1>
        <p className="lead">
          已经答完了，你可以直接关闭这个页面。
        </p>
        {result && (
          <button className="btn" onClick={() => onStage('result')}>回看基础评估</button>
        )}
        <button className={result ? 'txt' : 'btn'} onClick={restart}>重新测评</button>
      </div>
    )
  }
  return (
    <div className="basic-report">
      <div className="space">
        <span className="kicker">FORMA / 身体数据</span>
        <span className="tag">免费评估</span>
      </div>
      <h1 ref={heading} tabIndex={-1}>你的基础评估</h1>
      <div className="basic-score">
        <div className="space">
          <span>当前 BMI</span>
          <span>{body.heightCm} cm · {body.weightKg} kg</span>
        </div>
        <div className="basic-reading">
          <strong className="basic-value">{result.bmiLabel}</strong>
          <span>{result.low ? '低于' : '高于'}成人参考区间</span>
        </div>
        <div className="basic-reference">
          <span>成人参考区间（20 岁及以上）</span>
          <span>18.5 ≤ BMI &lt; 25</span>
        </div>
      </div>
      <h2>怎么看这个数字？</h2>
      <p>两个人的 BMI 一样，肌肉和脂肪的比例却可能差很多。单看这个数字，没法判断你是否健康。</p>
      <h2>{result.low ? '一直偏瘦，还是最近才变轻？' : '需要调整体重吗？'}</h2>
      <p>{result.low
        ? '如果一直偏瘦，可以问问医生有没有必要增重。如果没刻意减重，体重却一直在降，建议尽早看医生，告诉医生最近轻了多少、胃口有没有变化。'
        : '先别急着定目标。可以和医生聊聊最近的体重变化，问问：“我需要减重吗？如果需要，从哪儿开始比较好？”有最近的体检报告也可以带上。'}</p>
      <p className="muted">基础评估只看 BMI，不提供饮食计划或体重预测。</p>
      <button className="btn" onClick={() => onStage('done')}>完成测评 <Icon name="check" /></button>
      <div className="space">
        <button className="txt" onClick={() => onStage(null)}><Icon name="edit" size={16} />核对身高和体重</button>
        <button className="txt" onClick={restart}>重新测评</button>
      </div>
    </div>
  )
}
