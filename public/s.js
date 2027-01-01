// The tracking script. Put it on a site with:
//   <script defer src="https://YOUR-ANALYTICS-HOST/s.js" data-site="SITE-ID"></script>
// It counts page views by itself. For your own events: window.stats?.track('signup', { plan: 'pro' })
;(() => {
  const script = document.currentScript
  const site = script?.dataset.site
  if (!site || window.stats || navigator.webdriver) return
  const url = `${new URL(script.src).origin}/api/track?site=${site}`

  // Sent as plain text, which spares a CORS preflight for every visitor. `keepalive`
  // lets it finish when the page closes. The id makes a second try count once.
  const send = (body, retry) =>
    fetch(url, { method: 'POST', body, keepalive: true, credentials: 'omit' }).catch(() => {
      if (retry) setTimeout(send, 2000, body, false)
    })

  const track = (name, props) => {
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36)
    const event = { id, name, url: location.href, referrer: document.referrer, props }
    send(JSON.stringify(event), true)
  }

  let lastPath
  const view = () => {
    if (location.pathname === lastPath) return
    lastPath = location.pathname
    track('pageview')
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
    lastPath = undefined
    view()
  })

  window.stats = { track }
  // A page loaded ahead of time counts once it's really opened.
  if (document.prerendering) document.addEventListener('prerenderingchange', view, { once: true })
  else view()
})()
