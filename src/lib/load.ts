import { lastSite } from './site-morph'

/**
 * Whether a loader should hold the page back until the numbers are there. Yes when another
 * screen opens. Not when only the period or a filter changes: then the click shows at once,
 * and the old numbers stay, faded, until the new ones come.
 */
export const shouldWait = (cause: 'enter' | 'stay' | 'preload', siteId: string) =>
  !(cause === 'stay' && lastSite() === siteId)
