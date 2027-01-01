import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'

/** A smooth curve through every point that never goes above or below its neighbors. */
export function curve(values: number[], max: number) {
  const n = values.length
  const top = max || 1
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50)
  const y = values.map((value) => 100 - (value / top) * 100)
  if (n < 2) return { line: '', last: '' }
  const slope = y.slice(1).map((next, i) => next - y[i]!)
  const tangent = y.map((_, i) => {
    const before = slope[i - 1] ?? slope[i] ?? 0
    const after = slope[i] ?? before
    if (before * after <= 0) return 0
    return (2 * before * after) / (before + after)
  })
  const step = 100 / (n - 1) / 3
  const parts = slope.map((_, i) => {
    const [a, b] = [y[i]!, y[i + 1]!]
    return `C${x(i) + step} ${a + tangent[i]! / 3} ${x(i + 1) - step} ${b - tangent[i + 1]! / 3} ${x(i + 1)} ${b}`
  })
  return {
    line: `M0 ${y[0]}${parts.slice(0, -1).join('')}`,
    last: `M${x(n - 2)} ${y[n - 2]}${parts.at(-1)}`,
  }
}

/** A round number at or above the highest value, that splits in even steps. */
export function niceMax(highest: number, steps = 4) {
  if (highest <= steps) return steps
  const rough = highest / steps
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((n) => n * power).find((n) => n >= rough && n % 1 === 0) ?? Math.ceil(rough)
  return step * steps
}

export const prefersStill = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function resample(values: number[], length: number) {
  if (values.length === length) return values
  if (values.length < 2) return Array.from({ length }, () => values[0] ?? 0)
  return Array.from({ length }, (_, i) => {
    const at = (i / Math.max(1, length - 1)) * (values.length - 1)
    const low = Math.floor(at)
    return values[low]! + ((values[low + 1] ?? values[low]!) - values[low]!) * (at - low)
  })
}

/** Moves from the old values to the new ones, so a line bends into its next shape. */
export function useTween(target: number[], ms = 450) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  const key = target.join()
  useEffect(() => {
    const from = resample(current.current, target.length)
    const show = (values: number[]) => {
      current.current = values
      setShown(values)
    }
    if (prefersStill() || from.join() === key) return show(target)
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / ms)
      const eased = 1 - (1 - t) ** 4
      show(target.map((value, i) => from[i]! + (value - from[i]!) * eased))
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
    // The values themselves decide, not the array they come in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ms])
  return shown.length === target.length ? shown : resample(shown, target.length)
}

/**
 * Which point the pointer is at. `plot` goes on the element the lines are drawn in.
 *
 * A finger sliding sideways reads like a mouse does, and lets go when it lifts. With
 * `keepsTap`, a tap picks a point that stays until the next tap somewhere else.
 */
export function useScrub(length: number, { keepsTap = false } = {}) {
  const [index, setIndex] = useState<number | null>(null)
  const plot = useRef<HTMLDivElement>(null)
  /** This tap picked another point, so it only reads and opens nothing. */
  const isNewTap = useRef(false)
  const point = useCallback(
    (event: PointerEvent) => {
      const box = plot.current?.getBoundingClientRect()
      if (!box || box.width === 0 || length < 2) return
      const at = ((event.clientX - box.left) / box.width) * (length - 1)
      // A little room at the ends, and nothing when pointing at the names or numbers.
      const next = at < -0.5 || at > length - 0.5 ? null : Math.min(length - 1, Math.max(0, Math.round(at)))
      setIndex((old) => {
        if (event.type === 'pointerdown') isNewTap.current = event.pointerType === 'touch' && old !== next
        return next
      })
    },
    [length],
  )
  const onPointerDown = useCallback(
    (event: PointerEvent) => {
      if (keepsTap) point(event)
    },
    [keepsTap, point],
  )
  const onPointerLeave = useCallback(
    (event: PointerEvent) => {
      if (!(keepsTap && event.pointerType === 'touch')) setIndex(null)
    },
    [keepsTap],
  )
  useEffect(() => {
    if (!keepsTap || index === null) return
    const away = (event: globalThis.PointerEvent) => {
      if (event.pointerType === 'touch' && !plot.current?.contains(event.target as Node)) setIndex(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [keepsTap, index])
  return {
    index: index !== null && index < length ? index : null,
    setIndex,
    plot,
    isNewTap,
    bind: { onPointerMove: point, onPointerDown, onPointerLeave },
  }
}
