import { timingSafeEqual } from 'node:crypto'

/** For secrets: how long it takes doesn't tell how much of a guess was right. */
export function isEqual(a: string, b: string) {
  const [one, other] = [Buffer.from(a), Buffer.from(b)]
  return one.length === other.length && timingSafeEqual(one, other)
}
