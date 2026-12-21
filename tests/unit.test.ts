import test from 'node:test'
import assert from 'node:assert/strict'
import { assess, Problem } from '../src/server/algorithm'
import { bodyNotice, steps, targetRange, targetGuide, nextStep, conflict, type Draft } from '../src/model'
const base = {
  sex: 'f',
  age: 28,
  goal: 'lose',
  heightCm: 168,
  weightKg: 68,
  targetWeightKg: 63,
  activity: 'threeFour',
}
const now = new Date('2026-12-20T16:00:00Z')
test('BMI guidance respects raw thresholds, direction and the existing validation rules', () => {
  const notice = (weightKg: number, goal: Draft['goal'] = 'gain', heightCm = 200) =>
    bodyNotice({ heightCm, weightKg }, goal)
  assert.equal(notice(NaN), null)
  assert.equal(notice(44, 'lose', 119), null)
  for (const goal of ['lose', 'hold', 'gain'] as const) {
    for (const [height, weight, label, low] of [
      [168, 50, '17.7', true],
      [200, 73.9, '<18.5', true],
      [160, 102.4, '40.0', false],
      [160, 110, '43.0', false],
    ] as const) {
      const result = notice(weight, goal, height)
      assert.ok(result?.blocked)
      assert.equal(result.low, low)
      assert.equal(result.bmiLabel, label)
      assert.throws(() => assess({ ...base, goal, heightCm: height, weightKg: weight }), Problem)
    }
  }
  assert.equal(notice(73.9, 'lose')?.blocked, true) // 18.475 rounds to 18.5
  assert.equal(notice(74, 'lose'), null)
  assert.equal(notice(99.9), null) // 24.975 rounds to 25
  assert.equal(notice(100)?.blocked, false)
  assert.equal(notice(120, 'lose'), null)
  assert.equal(notice(159.9, 'lose'), null)
  assert.equal(notice(160, 'gain')?.blocked, true)
  for (const weightKg of [73.9, 74, 100, 119.9, 120, 159.9, 160]) {
    assert.equal(!!notice(weightKg)?.blocked, !steps[2].safeParse({ heightCm: 200, weightKg }).success)
  }
})
test('maintaining weight gives practical guidance without changing the allowed goal', () => {
  const notice = (weightKg: number, heightCm = 200) => bodyNotice({ heightCm, weightKg }, 'hold')
  assert.equal(notice(NaN), null)
  assert.equal(notice(100.01), null)
  assert.equal(notice(73.9)?.blocked, true)
  for (const weight of [74, 99.9]) {
    const result = notice(weight)
    assert.equal(result?.blocked, false)
    assert.match(result!.title, /在成人参考区间内/)
    assert.match(result!.message, /每周/)
  }
  // 24.975 and 39.975 round up on display, but must stay below the cutoffs.
  assert.doesNotMatch(notice(99.9)!.title, /25\.0/)
  assert.doesNotMatch(notice(159.9)!.title, /40\.0/)
  for (const weight of [100, 120, 159.9]) {
    const result = notice(weight)
    assert.equal(result?.blocked, false)
    assert.match(result!.title, /高于成人参考区间/)
    assert.match(result!.message, /医生/)
  }
  assert.equal(notice(160)?.blocked, true)
  assert.match(notice(100, 168)!.title, /35\.4/)
  assert.deepEqual(targetRange({ heightCm: 168, weightKg: 100, goal: 'hold' }), { min: 100, max: 100 })
})
test('check whether the chosen goal has any legal tenth of a kilogram', () => {
  const low: Draft = { goal: 'lose', heightCm: 120, weightKg: 30 }
  assert.equal(targetRange(low), null)
  assert.equal(nextStep({ ...low, sex: 'f', age: 28, targetWeightKg: 30, activity: 'none' }), 2)
  assert.deepEqual(targetRange({ ...low, weightKg: 30.1 }), { min: 30, max: 30 })
  assert.deepEqual(targetRange({ ...low, goal: 'hold' }), { min: 30, max: 30 })
  assert.deepEqual(targetRange({ goal: 'lose', heightCm: 168, weightKg: 68 }), { min: 52.3, max: 67.9 })
  assert.equal(targetRange({ goal: 'lose', heightCm: 160, weightKg: 47.4 }), null)
  assert.equal(targetRange({ goal: 'gain', heightCm: 160, weightKg: 76.7 }), null)
  assert.deepEqual(targetRange({ goal: 'gain', heightCm: 160, weightKg: 76.6 }), { min: 76.7, max: 76.7 })
})
test('explanations follow the actual endpoints, including one option and the 20 kg cap', () => {
  const guide = (goal: Draft['goal'], heightCm: number, weightKg: number) =>
    targetGuide({ goal, heightCm, weightKg })
  assert.match(guide('lose', 168, 68)!.lower, /18\.5/)
  assert.match(guide('lose', 168, 68)!.upper, /轻/)
  assert.match(guide('lose', 168, 90)!.lower, /20 kg/)
  assert.match(guide('gain', 160, 64)!.upper, /30/)
  assert.match(guide('gain', 200, 80)!.upper, /20 kg/)
  assert.match(guide('gain', 160, 64)!.lower, /重/)
  assert.match(guide('lose', 120, 30.1)!.lower, /30 kg/)
  assert.equal(guide('hold', 168, 68), null)
  assert.equal(guide('gain', 160, 76.8), null)
})
test('every offered target is valid, including endpoints and strict BMI boundaries', () => {
  for (const h of [120, 150.5, 160, 168, 200, 220])
    for (const w of [30, 30.1, 47.4, 60, 68, 76.6, 76.7, 80, 105, 140, 190])
      for (const goal of ['hold', 'lose', 'gain'] as const) {
        const draft = { goal, heightCm: h, weightKg: w }
        if (w * 10000 < 18.5 * h * h || w * 10000 >= 40 * h * h) continue
        const bounds = targetRange(draft)
        for (let k = Math.round(w * 10) - 201; k <= Math.round(w * 10) + 201; k++) {
          const t = k / 10
          const allowed =
            t >= 30 &&
            t <= 250 &&
            Math.abs(k - Math.round(w * 10)) <= 200 &&
            t * 10000 >= 18.5 * h * h &&
            (goal === 'hold' ? t === w : goal === 'lose' ? t < w : t > w && t * 10000 < 30 * h * h)
          assert.equal(!!bounds && t >= bounds.min && t <= bounds.max, allowed)
          if (allowed) assert.equal(conflict({ ...draft, targetWeightKg: t }), '')
        }
      }
})
test('Asia/Shanghai calendar, formula and curve endpoints', () => {
  const v = assess(base, now)
  assert.equal(v.bmi, 24.1)
  assert.equal(v.dailyKcal, 2290)
  assert.equal(v.baseDate.toISOString().slice(0, 10), '2026-12-21')
  assert.equal(v.targetDate?.toISOString().slice(0, 10), '2027-05-10')
  assert.equal(v.reviewDate, null)
  assert.equal(v.curve.length, 141)
  assert.deepEqual(v.curve[0], { day: 0, kg: 68 })
  assert.deepEqual(v.curve[140], { day: 140, kg: 63 })
})
test('round an exact BMI midpoint up to the nearest tenth', () => {
  const v = assess({ ...base, heightCm: 200, weightKg: 80.6, targetWeightKg: 80 }, now)
  assert.equal(v.bmi, 20.2) // 80.6 / 4 = 20.15
})
test('round an exact energy midpoint up to the nearest ten kcal', () => {
  const v = assess({ ...base, heightCm: 160, weightKg: 72.6, activity: 'none' }, now)
  assert.equal(v.dailyKcal, 2000) // 1425 × 1.4 = 1995
})
test('maintain, gain, decimals, inclusive age limits', () => {
  const v = assess({ ...base, goal: 'hold', age: 78, weightKg: 90, targetWeightKg: 90 }, now)
  assert.equal(v.targetDate, null)
  assert.equal(v.curve.length, 29)
  assert.ok(v.curve.every((p) => p.kg === 90))
  const a = assess({ ...base, age: 20, goal: 'gain', sex: 'm', weightKg: 66.2, targetWeightKg: 66.3 }, now)
  assert.equal(a.curve.at(-1)?.day, 3)
  assert.equal(a.curve.at(-1)?.kg, 66.3)
})
for (const [field, values] of Object.entries({
  heightCm: [undefined, null, 0, 119.9, 220.1, 170.11, Infinity, '168', [], true],
  weightKg: [undefined, 0, -70, 29.9, 250.1, 68.85, '68', NaN],
  age: [null, undefined, false, 19, 79, 20.5, '20', {}, 1e100],
  targetWeightKg: [undefined, 0, -1, 68, 85, 30, 63.01],
  activity: [undefined, 'daily'],
  goal: ['hold', 'gain', 'muscle'],
  sex: ['x'],
})) {
  test('reject invalid ' + field, () => {
    for (const x of values) assert.throws(() => assess({ ...base, [field]: x }), Problem)
  })
}
