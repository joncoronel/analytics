// The tracking script. Put it on every page of a site with:
//   <script defer src="https://YOUR-ANALYTICS-HOST/s.js" data-site="SITE-ID"></script>
// or from the site's own address, which blockers leave alone (README.md).
//
// By itself it counts page views, time and scrolling on a page, clicks on links to other
// sites, downloads, missing pages and how fast pages load. Your own events:
//   window.stats?.track('signup', { plan: 'pro' })
//   window.stats?.track('purchase', { plan: 'pro' }, { amount: 29, currency: 'USD' })
//
// To leave your own visits out in a browser, use "Your visits" in the dashboard. It opens the
// site with ?stats=off and a code that only you have. ?stats=on counts them again.
;(() => {
  const script = document.currentScript
  const site = script?.dataset.site
  // Checked by its function: an element with id="stats" is window.stats too.
  if (!site || typeof window.stats?.track === 'function' || navigator.webdriver) return

  // At a site's own address the script is /hi_/a.js, and its messages go to /hi_/e.
  const path = new URL(script.src).pathname === '/s.js' ? '/api/track' : 'e'
  const url = new URL(`${path}?site=${site}`, script.src).href

  // Your own visits.

  const OFF = 'stats-off'
  /** While a code is being checked, what the page sends waits for the answer. */
  let isOwner = false
  /** Tells the dashboard that opened this page, and whoever looks at it. */
  const tell = (answer, words) => {
    window.opener?.postMessage({ stats: answer }, '*')
    // Nothing on this site, or opened from it later, has to reach the dashboard's tab.
    window.opener = null
    const note = document.createElement('div')
    note.role = 'status'
    note.textContent = words
    note.style.cssText =
      'all:initial;position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);' +
      'box-sizing:border-box;width:max-content;max-width:calc(100vw - 32px);padding:12px 18px;' +
      'border-radius:14px;background:#26272b;color:#fff;font:500 15px/1.4 system-ui,sans-serif;' +
      'box-shadow:0 0 0 1px #fff3,0 8px 24px #0004'
    // Next to the body and not in it, so it isn't in the way of an app that fills the body.
    document.documentElement.append(note)
    setTimeout(() => note.remove(), 10_000)
  }
  try {
    const address = new URL(location.href)
    const [choice, code] = (address.searchParams.get('stats') ?? '').split('.')
    if (choice === 'on' || choice === 'off') {
      // So the link isn't passed on by accident.
      address.searchParams.delete('stats')
      history.replaceState(history.state, '', address)
    }
    if (choice === 'off' && code) {
      isOwner = fetch(url, { method: 'POST', body: JSON.stringify({ code }), credentials: 'omit' })
        .then(({ status }) => {
          if (status !== 204) throw new Error('Not the code of this site')
          localStorage.setItem(OFF, '1')
          tell('off', "Your visits aren't counted in this browser")
          return true
        })
        .catch(() => {
          // Without the dashboard it's just a link somebody made up, and the visit counts.
          if (window.opener) tell('failed', "That didn't work. Try again from the dashboard")
          return false
        })
    }
    if (choice === 'on') {
      const wasOff = localStorage.getItem(OFF)
      localStorage.removeItem(OFF)
      if (wasOff || window.opener) tell('on', 'Your visits are counted again')
    }
    if (localStorage.getItem(OFF)) {
      window.stats = { track() {} }
      return
    }
  } catch {
    // No storage here, so there's no choice to remember either.
  }

  // Sent as plain text, which spares a CORS preflight for every visitor. `keepalive`
  // lets it finish when the page closes. The id makes a second try count once.
  // Never throws, whatever it's given: it runs inside the site's own code.
  const send = async (message, retry) => {
    if (await isOwner) return
    try {
      const body = JSON.stringify(message)
      return await fetch(url, { method: 'POST', body, keepalive: true, credentials: 'omit' })
    } catch {
      if (!retry) return
      await new Promise((resolve) => setTimeout(resolve, 2000))
      return send(message, false)
    }
  }

  const track = (name, props, revenue) =>
    send(
      {
        id: Math.random().toString(36).slice(2) + Date.now().toString(36),
        name,
        url: location.href,
        referrer: document.referrer,
        props,
        revenue: revenue?.amount,
        currency: revenue?.currency,
      },
      true,
    )

  // Time and scrolling on the open page. Time counts only while the page is in view.

  let page

  const openPage = (isFirst) => {
    const opened = { engaged: 0, sent: -1, deepest: 0, height: 0, since: 0, isFirst }
    opened.id = track('pageview')
      .then((response) => (response?.status === 200 ? response.json() : null))
      .then((answer) => answer?.view)
      .catch(() => {})
    page = opened
    resume()
    measureScroll()
  }
  const resume = () => {
    if (page && document.visibilityState === 'visible') page.since ||= performance.now()
  }
  const pause = () => {
    if (!page?.since) return
    page.engaged += performance.now() - page.since
    page.since = 0
  }
  // In pixels. The page may still be empty, so how much of it that is comes later.
  const measureScroll = () => {
    if (page && !page.height) page.deepest = Math.max(page.deepest, scrollY + innerHeight)
  }
  const pageHeight = () => document.documentElement.scrollHeight
  /** Sends the totals so far, so it can be repeated. Skipped when under a second was added. */
  const report = () => {
    if (!page) return
    pause()
    const { id, engaged, sent, deepest, height, isFirst } = page
    if (engaged - sent < 1000) return
    page.sent = engaged
    const scroll = Math.min(100, (deepest / (height || pageHeight() || 1)) * 100)
    const message = { engaged, scroll, vitals: isFirst ? vitals() : undefined }
    id.then((view) => view && send({ view, ...message }, true))
  }

  addEventListener('scroll', measureScroll, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resume()
    else report()
  })
  addEventListener('pagehide', report)

  // How fast the first page was. Later ones in a single-page app have no such numbers.

  const observe = (type, use, options) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(use)).observe({
        type,
        buffered: true,
        ...options,
      })
    } catch {
      // This browser doesn't measure it.
    }
  }
  const navigation = performance.getEntriesByType('navigation')[0]
  // A page loaded ahead of time was waiting before the visitor came. Read when it's
  // needed, as it's only known once the page is opened.
  const openedAt = () => navigation?.activationStart ?? 0

  // A page in the background isn't painted until it's looked at, which says nothing
  // about its speed. So paints count only until the page was first hidden.
  let hiddenAt = Infinity
  if (!document.prerendering) {
    const past = performance
      .getEntriesByType('visibility-state')
      .find((entry) => entry.name === 'hidden' && entry.startTime >= openedAt())
    if (past) hiddenAt = past.startTime
    else if (document.visibilityState === 'hidden') hiddenAt = 0
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Math.min(hiddenAt, performance.now())
  })

  const paints = {}
  observe('paint', (entry) => {
    if (entry.name === 'first-contentful-paint') paints.fcp = entry.startTime
  })
  observe('largest-contentful-paint', (entry) => {
    if (entry.startTime < hiddenAt) paints.lcp = entry.startTime
  })

  // Layout shifts close together are one: at most 1 s apart, and 5 s in all.
  let cls = window.PerformanceObserver?.supportedEntryTypes?.includes('layout-shift') ? 0 : undefined
  let shift = { sum: 0, first: 0, last: 0 }
  observe('layout-shift', (entry) => {
    if (entry.hadRecentInput) return
    const isSame = entry.startTime - shift.last < 1000 && entry.startTime - shift.first < 5000
    shift = {
      sum: (isSame ? shift.sum : 0) + entry.value,
      first: isSame ? shift.first : entry.startTime,
      last: entry.startTime,
    }
    cls = Math.max(cls, shift.sum)
  })

  // The 10 slowest interactions. One of every 50 is left out, as Google does, so a
  // single hiccup on a page with much to click isn't its speed.
  const interactions = new Map()
  const interacted = ({ interactionId, duration }) => {
    if (!interactionId) return
    interactions.set(interactionId, Math.max(interactions.get(interactionId) ?? 0, duration))
    if (interactions.size <= 10) return
    const [fastest] = [...interactions].sort((a, b) => a[1] - b[1])[0]
    interactions.delete(fastest)
  }
  observe('event', interacted, { durationThreshold: 40 })
  // Also when it was faster than that, so quick pages have a number too.
  observe('first-input', interacted)
  const inp = () => {
    const slowest = [...interactions.values()].sort((a, b) => b - a)
    const skip = Math.floor((performance.interactionCount ?? 0) / 50)
    return slowest[Math.min(skip, slowest.length - 1)]
  }

  const sinceOpened = (time) => (time === undefined ? undefined : Math.max(0, time - openedAt()))
  const vitals = () => {
    return {
      ttfb: sinceOpened(navigation?.responseStart),
      fcp: paints.fcp < hiddenAt ? sinceOpened(paints.fcp) : undefined,
      lcp: sinceOpened(paints.lcp),
      cls,
      inp: inp(),
    }
  }

  // Page views.

  let lastPath
  const view = () => {
    // A page loaded ahead of time counts once it's really opened, also when it changes
    // its own address before that.
    if (document.prerendering) return
    if (location.pathname === lastPath) {
      if (page) page.height = 0
      return
    }
    const isFirst = lastPath === undefined
    lastPath = location.pathname
    report()
    openPage(isFirst)
    if (isFirst && navigation?.responseStatus === 404) track('404')
  }

  // Apps that change the page without loading it. The wait turns a redirect
  // right after a navigation into one page view.
  let timer
  const navigated = () => {
    // The old page is still there now, and its height tells how far down people got.
    if (page) page.height ||= pageHeight()
    clearTimeout(timer)
    timer = setTimeout(view, 50)
  }
  for (const method of ['pushState', 'replaceState']) {
    const original = history[method]
    history[method] = function (...args) {
      original.apply(this, args)
      navigated()
    }
  }
  addEventListener('popstate', navigated)
  // Back to a page the browser had kept whole.
  addEventListener('pageshow', (event) => {
    if (!event.persisted) return
    lastPath = location.pathname
    openPage(false)
  })

  // Links to other sites, and downloads.

  const FILE = /\.(pdf|zip|rar|7z|gz|dmg|pkg|exe|msi|apk|csv|xlsx?|docx?|pptx?|txt|mp3|mp4|mov|wav|epub)$/i
  const clicked = (event) => {
    if (event.type === 'auxclick' && event.button !== 1) return
    const link = event.target?.closest?.('a[href]')
    if (!link || !/^https?:$/.test(link.protocol)) return
    // Without the query, which can hold anything.
    const target = link.origin + link.pathname
    if (FILE.test(link.pathname)) track('download', { url: target })
    else if (link.hostname !== location.hostname) track('outbound', { url: target })
  }
  document.addEventListener('click', clicked, true)
  document.addEventListener('auxclick', clicked, true)

  window.stats = { track: (name, props, revenue) => void track(name, props, revenue) }
  document.addEventListener('prerenderingchange', view, { once: true })
  view()
})()
