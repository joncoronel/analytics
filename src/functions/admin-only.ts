import { createMiddleware } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { isAdmin } from '../server/access'

/**
 * On every server function. src/server/route.ts already checks each request, but lets shared
 * dashboards through: this keeps a page there from calling a private function by mistake.
 */
export const adminOnly = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  if (!(await isAdmin(getRequest()))) throw new Error('Sign in first')
  return next()
})
