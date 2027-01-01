import { FilterIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { useDeferredValue, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/cubby-ui/button'
import { Input } from '@/components/ui/cubby-ui/input'
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/cubby-ui/sheet'
import { Skeleton } from '@/components/ui/cubby-ui/skeleton/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/cubby-ui/tabs'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { DIMENSIONS, valueLabel } from '@/lib/dimensions'
import { count, duration, percent } from '@/lib/format'
import { usePreload } from '@/lib/preload'
import { breakdownQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'
import type { BreakdownRow, Dimension } from '@/server/query'
import { Change } from './change'
import { isFilter, useReport } from './report-context'
import { Slab, SlabHeader } from './slab'

const ROWS = 8
const isPage = (dimension: Dimension) => dimension === 'page'
/** Pages and events are counted by how often, the rest by people. */
const amountOf = (dimension: Dimension, row: BreakdownRow) =>
  dimension === 'event' || dimension === 'missing_page' ? row.events : row.visitors

/** One question about the visits, with a few ways to ask it. */
export function BreakdownPanel({
  title,
  dimensions,
  className,
  children,
}: {
  title: string
  dimensions: [Dimension, ...Dimension[]]
  className?: string
  children?: ReactNode
}) {
  const { source, query, compare } = useReport()
  const preload = usePreload()
  const [dimension, setDimension] = useState<Dimension>(dimensions[0])
  const { data, isPlaceholderData } = useQuery(breakdownQuery(source, query, dimension, { limit: ROWS, compare }))
  const words = DIMENSIONS[dimension]
  const most = Math.max(1, ...(data?.rows.map((row) => amountOf(dimension, row)) ?? []))

  return (
    <Slab className={cn('flex flex-col p-5 sm:p-6', className)} aria-label={title}>
      <SlabHeader title={title}>
        {dimensions.length > 1 && (
          <Tabs value={dimension} onValueChange={(value) => setDimension(value as Dimension)} className="-mx-1 max-w-[calc(100%+0.5rem)] overflow-x-auto px-1 [scrollbar-width:none]">
            <TabsList size="small" aria-label={`${title} by`}>
              {dimensions.map((value) => (
                <TabsTrigger key={value} value={value} {...preload(breakdownQuery(source, query, value, { limit: ROWS, compare }))}>
                  {DIMENSIONS[value].title}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
      </SlabHeader>
      <ul
        aria-label={words.title}
        aria-busy={isPlaceholderData}
        className={cn('mt-4 grid auto-rows-9 grid-cols-1 lg:min-h-76 content-start gap-y-0.5 transition-opacity duration-200', isPlaceholderData && 'opacity-60')}
      >
        {!data && Array.from({ length: ROWS }, (_, i) => (
          <li key={i} className="flex items-center">
            <Skeleton className="h-6 rounded-md" style={{ width: `${88 - i * 9}%` }} />
          </li>
        ))}
        {data?.rows.map((row) => (
          <ListRow key={row.value} dimension={dimension} row={row} most={most} />
        ))}
        {data?.rows.length === 0 && <li className="text-muted-foreground flex items-center">{words.none}</li>}
      </ul>
      <div className="mt-3 flex min-h-8 items-center justify-between gap-4">
        {data && data.total > ROWS && <AllRows dimension={dimension} total={data.total} />}
        {children}
      </div>
    </Slab>
  )
}

function ListRow({ dimension, row, most, isFull }: { dimension: Dimension; row: BreakdownRow; most: number; isFull?: boolean }) {
  const { toggle, isOn } = useReport()
  const { name, rest } = valueLabel(dimension, row.value)
  const amount = amountOf(dimension, row)
  // There's no filter for missing pages: nobody reads them on purpose.
  const filter = dimension === 'missing_page' ? null : isFilter(dimension, row.value)
  const isActive = filter !== null && isOn(filter)
  const content = (
    <>
      {/* In the full list the bar stays under the name, clear of the other numbers. */}
      <span className={cn('flex h-full min-w-0 flex-1 items-center', isFull && 'relative')}>
        <span
          aria-hidden
          className="bg-data-soft absolute inset-y-0.5 left-0 min-w-2 rounded-lg transition-[width] duration-500 ease-out-expo motion-reduce:transition-none"
          style={{ width: `${(amount / most) * 100}%` }}
        />
        <span className="relative truncate px-2.5">
          {name} {rest && <span className="text-muted-foreground">{rest}</span>}
        </span>
      </span>
      {filter && (
        <HugeiconsIcon
          icon={FilterIcon}
          strokeWidth={2}
          aria-hidden
          className={cn(
            'relative size-4 shrink-0 opacity-0 transition-[opacity,translate] duration-150 group-hover:translate-x-0 group-hover:opacity-70 group-focus-visible:translate-x-0 group-focus-visible:opacity-70',
            isActive ? 'translate-x-0 opacity-100 group-hover:opacity-100' : 'translate-x-1',
          )}
        />
      )}
      {isFull && isPage(dimension) && (
        <>
          <span className="text-muted-foreground relative hidden w-16 text-right tabular-nums sm:block">{count(row.pageviews)}</span>
          <span className="text-muted-foreground relative hidden w-16 text-right tabular-nums sm:block">{row.engagedSeconds === null ? 'None' : duration(row.engagedSeconds)}</span>
          <span className="text-muted-foreground relative hidden w-14 text-right tabular-nums sm:block">{row.scrollPercent === null ? 'None' : percent(row.scrollPercent / 100)}</span>
        </>
      )}
      <Change now={row.visitors} before={row.previousVisitors} className="text-muted-foreground relative hidden w-17 shrink-0 justify-end text-xs sm:inline-flex" />
      <span className={cn('relative shrink-0 pr-2.5 text-right font-medium tabular-nums', isFull ? 'w-17' : 'min-w-11')}>
        <TextMorph value={amount} />
      </span>
    </>
  )
  const shared = 'relative flex h-9 w-full items-center gap-2 rounded-lg text-left'
  return (
    <li>
      {filter ? (
        <button
          type="button"
          aria-pressed={isActive}
          onClick={() => toggle(filter)}
          className={cn(shared, 'group hover:bg-surface-hover focus-visible:outline-ring cursor-pointer transition-colors duration-150 focus-visible:outline-2', isActive && 'font-semibold')}
        >
          {content}
        </button>
      ) : (
        <div className={shared}>{content}</div>
      )}
    </li>
  )
}

/** The whole list, with search. */
function AllRows({ dimension, total }: { dimension: Dimension; total: number }) {
  const { source, query, compare } = useReport()
  const preload = usePreload()
  const [isOpen, setOpen] = useState(false)
  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="sm" className="-ml-2.5" />} {...preload(breakdownQuery(source, query, dimension, { limit: PAGE, search: '', compare }))}>
        See all {count(total)}
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{DIMENSIONS[dimension].title}</SheetTitle>
        </SheetHeader>
        {isOpen && <AllRowsList dimension={dimension} />}
      </SheetContent>
    </Sheet>
  )
}

const PAGE = 100
function AllRowsList({ dimension }: { dimension: Dimension }) {
  const { source, query, compare } = useReport()
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const search = useDeferredValue(text.trim())
  const { data, isPlaceholderData } = useQuery(breakdownQuery(source, query, dimension, { limit, search, compare }))
  const most = Math.max(1, ...(data?.rows.map((row) => amountOf(dimension, row)) ?? []))
  return (
    <SheetBody>
      <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Search" aria-label={`Search ${DIMENSIONS[dimension].title.toLowerCase()}`} />
      {isPage(dimension) && (
        <div className="text-muted-foreground mt-4 hidden items-center gap-2 text-xs sm:flex" aria-hidden>
          <span className="flex-1 px-2.5">Page</span>
          <span className="w-4" />
          <span className="w-16 text-right">Views</span>
          <span className="w-16 text-right">Time</span>
          <span className="w-14 text-right">Scrolled</span>
          {compare && <span className="w-17 text-right">Change</span>}
          <span className="w-17 pr-2.5 text-right">Visitors</span>
        </div>
      )}
      <ul className={cn('mt-2 grid auto-rows-9 grid-cols-1 gap-y-0.5 transition-opacity', isPlaceholderData && 'opacity-60')}>
        {data?.rows.map((row) => <ListRow key={row.value} dimension={dimension} row={row} most={most} isFull />)}
        {data?.rows.length === 0 && <li className="text-muted-foreground flex items-center px-2.5">Nothing matches “{text}”</li>}
      </ul>
      {data && data.total > data.rows.length && (
        <Button variant="secondary" className="mt-4 w-full" onClick={() => setLimit(limit + PAGE)}>
          Show {count(Math.min(PAGE, data.total - data.rows.length))} more
        </Button>
      )}
    </SheetBody>
  )
}
