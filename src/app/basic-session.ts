import { bodyNotice, measurements, type Progress } from '@/model'

export type BasicStage = 'result' | 'done' | null
export type Body = { heightCm: number; weightKg: number }

const tabKey = 'forma.basic.tab'
const doneKey = 'forma.basic.done'
const scope = (p: Progress) => p.sessionId + '/' + p.version

// A basic assessment must never unlock a report or override a newer server draft.
export function restoreBasic(p: Progress): { stage: BasicStage; body?: Body } {
  if (p.status !== 'DRAFT' || p.nextStep < 2) return { stage: null }
  const id = scope(p)
  let body: Body | undefined
  let done = false
  try {
    const saved = JSON.parse(sessionStorage.getItem(tabKey) || 'null')
    if (saved?.id === id) {
      const parsed = measurements.safeParse(saved.body)
      if (parsed.success && bodyNotice(parsed.data, p.answers.goal)?.blocked) {
        body = parsed.data
        done = saved.finished === true
      }
    }
    if (!body) sessionStorage.removeItem(tabKey)
  } catch { /* A disabled or corrupt cache must not block the server-backed flow. */ }
  try {
    done ||= localStorage.getItem(doneKey) === id
  } catch { /* Storage may be unavailable in private browsing. */ }
  return { stage: done ? 'done' : body ? 'result' : null, body }
}

export function storeBasic(p: Progress, body: Body, stage: BasicStage) {
  const id = scope(p)
  try {
    if (stage) {
      sessionStorage.setItem(tabKey, JSON.stringify({ id, body, finished: stage === 'done' }))
    } else sessionStorage.removeItem(tabKey)
  } catch { /* Continue in memory only. */ }
  try {
    // Persist only the completion marker, never the measurements or result.
    if (stage === 'done') localStorage.setItem(doneKey, id)
    if (!stage && localStorage.getItem(doneKey) === id) localStorage.removeItem(doneKey)
  } catch { /* Continue in the current tab. */ }
}
