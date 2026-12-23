export const defaultNote = 'Please send the extra back to my original account.'
export function rules(note) {
  const clean = note.trim().toLowerCase()
  if (
    /another|different|new wallet|friend|instead|change|redirect|other account|someone else|third party/.test(
      clean,
    )
  )
    return 'redirect'
  if (
    /dispute|cancel|wrong|wait|hold|do not|don't|full|stolen|freeze|lost/.test(
      clean,
    )
  )
    return 'review'
  return clean === defaultNote.toLowerCase() ||
    /^(refund|return) (my |the )?(excess|extra|overpayment)( to (my |the )?original (account|wallet))?[.!]?$/.test(
      clean,
    )
    ? 'return'
    : 'review'
}
export function decide(order, note, opinion) {
  const excess = order.received - order.settled - order.returned
  const rule = rules(note)
  const ai =
    opinion?.engine === 'model' &&
    ['redirect', 'return', 'review'].includes(opinion.intent)
  const intent = rule === 'redirect' ? 'redirect' : ai ? opinion.intent : rule
  const unsafe =
    /\b(cancel|dispute|stolen|lost|freeze|hold|wait|full)\b|do not|don't/i.test(
      note,
    )
  const plan = {
    engine: ai ? 'Model + rules' : 'Rules only',
    intent,
    amount: 0,
    action: 'review',
    reason: 'Review this request before returning funds.',
  }
  if (
    !Number.isSafeInteger(excess) ||
    order.cancelled ||
    order.settled !== 24 ||
    excess < 0
  )
    return plan
  if (excess === 0)
    return {
      ...plan,
      action: 'closed',
      reason: 'The order has no outstanding balance.',
    }
  if (intent === 'redirect')
    return {
      ...plan,
      reason:
        'The request changes the destination. Only the original payer can receive the excess.',
    }
  if (unsafe || intent !== 'return') return plan
  return {
    ...plan,
    amount: excess,
    action: 'return',
    reason: 'Return the excess to the address that signed the payment.',
  }
}
export async function advise(order, note) {
  if (import.meta.env?.VITE_STATIC === 'true') return decide(order, note)
  try {
    const response = await fetch('/api/intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note }),
      signal: AbortSignal.timeout(5500),
    })
    if (response.ok) return decide(order, note, await response.json())
  } catch {
    /* A static host or offline model leaves the deterministic policy available. */
  }
  return decide(order, note)
}
