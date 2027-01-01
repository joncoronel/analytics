import { useEffect, useState } from 'react'

/** Where this app is, such as "https://stats.example.com". Empty until the browser knows. */
export function useOrigin() {
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  return origin
}
