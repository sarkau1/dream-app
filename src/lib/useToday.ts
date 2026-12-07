import { useEffect, useState } from 'react'
import { todayLocal } from './dates'

/** Milliseconds from `now` until the next local midnight. */
export function msUntilMidnight(now = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return midnight.getTime() - now.getTime()
}

/**
 * Today's date ("YYYY-MM-DD"), kept current: it moves on at local midnight while the app stays
 * open, and is checked again when the app comes back to the foreground, since timers don't run
 * while a phone sleeps.
 */
export function useToday(): string {
  const [today, setToday] = useState(todayLocal)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const check = () => {
      setToday(todayLocal())
      clearTimeout(timer)
      // A second past midnight, so the new day has surely begun.
      timer = setTimeout(check, msUntilMidnight() + 1000)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    check()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
    }
  }, [])

  return today
}
