import { useSyncExternalStore } from 'react'

/** A site to leave your own visits out of, with the code that only you can get. */
export type OwnSite = { id: string; name: string; domain: string; isTracked: boolean; code: string }

// A site keeps your choice in its own storage, which can't be read from here. So this is what it
// last answered in this browser.
const KEY = 'own-visits'
const listeners = new Set<() => void>()
const read = () => {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    removeEventListener('storage', listener)
  }
}
const idsIn = (stored: string) => stored.split(' ').filter(Boolean)

/** Whether your visits to this site are left out in this browser. */
export function useIsLeftOut(siteId: string) {
  return idsIn(useSyncExternalStore(subscribe, read, () => '')).includes(siteId)
}

function remember(siteId: string, isLeftOut: boolean) {
  const others = idsIn(read()).filter((id) => id !== siteId)
  try {
    localStorage.setItem(KEY, [...others, ...(isLeftOut ? [siteId] : [])].join(' '))
  } catch {
    // No storage here. The site itself still knows.
  }
  for (const listener of listeners) listener()
}

const PATIENCE = 15_000

/** Opens the site, where the tracking script (public/s.js) makes the change and says so. False without an answer. */
export function changeOwnVisits({ id, domain, code }: OwnSite, isLeftOut: boolean): Promise<boolean> {
  const wanted = isLeftOut ? 'off' : 'on'
  const opened = window.open(`https://${domain}/?stats=${isLeftOut ? `off.${code}` : 'on'}`, '_blank')
  if (!opened) return Promise.resolve(false)
  return new Promise((resolve) => {
    const finish = (isDone: boolean) => {
      removeEventListener('message', hear)
      clearTimeout(timer)
      if (isDone) remember(id, isLeftOut)
      resolve(isDone)
    }
    const hear = ({ source, data }: MessageEvent) => {
      if (source === opened && data && typeof data.stats === 'string') finish(data.stats === wanted)
    }
    addEventListener('message', hear)
    const timer = setTimeout(() => finish(false), PATIENCE)
  })
}
