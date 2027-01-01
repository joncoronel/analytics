import { env } from 'cloudflare:workers'
import { createRemoteJWKSet, jwtVerify } from 'jose'

/**
 * Sign-in is Cloudflare Access: it checks who you are before the Worker runs, and signs
 * a token saying so. Checked here as well, because the Worker can also be reached at
 * addresses Access doesn't guard. Scripts get in with an Access service token.
 *
 * Without both settings (cloudflare.config.ts) nobody gets in, except with `pnpm dev`,
 * where there is no Access.
 */
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

export async function isAdmin(request: Request): Promise<boolean> {
  if (import.meta.env.MODE === 'development' && import.meta.env.DEV) return true
  const team: string = env.ACCESS_TEAM
  const audience: string = env.ACCESS_AUDIENCE
  const token = request.headers.get('cf-access-jwt-assertion')
  if (!token || !team || !audience) return false

  let keys = keySets.get(team)
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`))
    keySets.set(team, keys)
  }
  try {
    await jwtVerify(token, keys, {
      issuer: team,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })
    return true
  } catch (error) {
    console.warn('Refused an Access token', String(error))
    return false
  }
}

/** The sign-in is a cookie, so another site could make your browser send a request here. */
export function isFromElsewhere(request: Request) {
  if (request.method === 'GET' || request.method === 'HEAD') return false
  const origin = request.headers.get('origin')
  return origin !== null && origin !== new URL(request.url).origin
}
