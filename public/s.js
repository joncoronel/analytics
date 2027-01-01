// The tracking script. Put it on every page of a site with:
//   <script defer src="https://YOUR-ANALYTICS-HOST/s.js" data-site="SITE-ID"></script>
//
// By itself it counts page views, time and scrolling on a page, clicks on links to other
// sites, downloads, missing pages and how fast pages load. Your own events:
//   window.stats?.track('signup', { plan: 'pro' })
//   window.stats?.track('purchase', { plan: 'pro' }, { amount: 29, currency: 'USD' })
//
// Open your site once with ?stats=off to leave your own visits out in that browser, and
// with ?stats=on to count them again.
;(() => {
  const script = document.currentScript
  const site = script?.dataset.site
  if (!site || window.stats || navigator.webdriver) return

  const OFF = 'stats-off'
  try {
    const choice = new URLSearchParams(location.search).get('stats')
    if (choice === 'off') localStorage.setItem(OFF, '1')
    if (choice === 'on') localStorage.removeItem(OFF)
    if (localStorage.getItem(OFF)) {
      window.stats = { track() {} }
      return
    }
  } catch {
    // No storage here, so there's no choice to remember either.
  }

  const url = `${new URL(script.src).origin}/api/track?site=${site}`

  // Sent as plain text, which spares a CORS preflight for every visitor. `keepalive`
  // lets it finish when the page closes. The id makes a second try count once.
  const send = (message, retry) =>
    fetch(url, {
      method: 'POST',
      body: JSON.stringify(message),
      keepalive: true,
      credentials: 'omit',
    }).catch(
      () =>
        retry &&
        new Promise((resolve) => setTimeout(resolve, 2000)).then(() => send(message, false)),
    )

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

  const vitals = {}
  let page

  const openPage = (isFirst) => {
    const opened = { engaged: 0, sent: -1, scroll: 0, since: 0, isFirst }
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
  const measureScroll = () => {
    if (!page) return
    const height = document.documentElement.scrollHeight
    const seen = height ? ((scrollY + innerHeight) / height) * 100 : 0
    page.scroll = Math.max(page.scroll, Math.min(100, seen))
  }
  /** Sends the totals so far, so it can be repeated. Skipped when under a second was added. */
  const report = () => {
    if (!page) return
    pause()
    const { id, engaged, scroll, sent, isFirst } = page
    if (engaged - sent < 1000) return
    page.sent = engaged
    const message = { engaged, scroll, vitals: isFirst ? { ...vitals } : undefined }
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
  // A page loaded ahead of time was waiting before the visitor came.
  const start = navigation?.activationStart ?? 0
  if (navigation) vitals.ttfb = Math.max(0, navigation.responseStart - start)
  observe('paint', (entry) => {
    if (entry.name === 'first-contentful-paint') vitals.fcp = Math.max(0, entry.startTime - start)
  })
  observe('largest-contentful-paint', (entry) => {
    vitals.lcp = Math.max(0, entry.startTime - start)
  })
  // Layout shifts close together are one: at most 1 s apart, and 5 s in all.
  let shift = { sum: 0, first: 0, last: 0 }
  observe('layout-shift', (entry) => {
    if (entry.hadRecentInput) return
    const isSame = entry.startTime - shift.last < 1000 && entry.startTime - shift.first < 5000
    shift = {
      sum: (isSame ? shift.sum : 0) + entry.value,
      first: isSame ? shift.first : entry.startTime,
      last: entry.startTime,
    }
    vitals.cls = Math.max(vitals.cls ?? 0, shift.sum)
  })
  if ('PerformanceObserver' in window && PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) {
    vitals.cls = 0
  }
  observe(
    'event',
    (entry) => {
      if (entry.interactionId) vitals.inp = Math.max(vitals.inp ?? 0, entry.duration)
    },
    { durationThreshold: 40 },
  )

  // Page views.

  let lastPath
  const view = () => {
    if (location.pathname === lastPath) return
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
  // A page loaded ahead of time counts once it's really opened.
  if (document.prerendering) document.addEventListener('prerenderingchange', view, { once: true })
  else view()
})()
