const PREFIX = 'status.'

/** "status.example.com" is the status page of example.com. Null for any other address. */
export const statusDomain = (host: string) => (host.startsWith(PREFIX) ? host.slice(PREFIX.length) : null)

const pathOf = (domain: string) => `/status/${domain}`

/**
 * For the router: on a status address, "/" is the page that is at /status/DOMAIN elsewhere.
 * In the address bar it stays "/".
 */
export const statusRewrite = {
  input: ({ url }: { url: URL }) => {
    const domain = statusDomain(url.hostname)
    if (domain && url.pathname === '/') url.pathname = pathOf(domain)
    return url
  },
  output: ({ url }: { url: URL }) => {
    const domain = statusDomain(url.hostname)
    if (domain && url.pathname === pathOf(domain)) url.pathname = '/'
    return url
  },
}
