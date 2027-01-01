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
import { DIMENSIONS, isTranslated, matches, valueLabel } from '@/lib/dimensions'
import { count, duration, percent } from '@/lib/format'
import { usePreload } from '@/lib/preload'
import { PANEL_ROWS, panelQuery, searchQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { MAX_ROWS, type BreakdownRow, type Dimension } from '@/server/query'
import { BarRow } from './bar-row'
import { Change } from './change'
import { LoadError } from './load-error'
import { isFilter, useReport } from './report-context'
import { Slab, SlabHeader } from './slab'

const isPage = (dimension: Dimension) => dimension === 'page'
/** Events are counted by how often, the rest by people. */
const isCounted = (dimension: Dimension) => dimension === 'event' || dimension === 'missing_page'
const amountOf = (dimension: Dimension, row: BreakdownRow) => (isCounted(dimension) ? row.events : row.visitors)

/** One question about the visits, with a few ways to ask it. */
export function BreakdownPanel({
  title,
  dimensions,
  children,
}: {
  title: string
  dimensions: [Dimension, ...Dimension[]]
  children?: ReactNode
}) {
  const { source, query, compare } = useReport()
  const preload = usePreload()
  const [dimension, setDimension] = useState<Dimension>(dimensions[0])
  const { data, error, refetch, isPlaceholderData } = useQuery(panelQuery(source, query, dimension, compare))
  const words = DIMENSIONS[dimension]
  const most = Math.max(1, ...(data?.rows.map((row) => amountOf(dimension, row)) ?? []))

  return (
    <Slab className="flex flex-col p-5 sm:p-6" aria-label={title}>
      <SlabHeader title={title}>
        {dimensions.length > 1 && (
          <Tabs value={dimension} onValueChange={(value) => setDimension(value as Dimension)} className="-mx-1 max-w-[calc(100%+0.5rem)] overflow-x-auto px-1 [scrollbar-width:none]">
            <TabsList size="small" aria-label={`${title} by`}>
              {dimensions.map((value) => (
                <TabsTrigger key={value} value={value} {...preload(panelQuery(source, query, value, compare))}>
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
        {!data && error && <li className="row-span-2"><LoadError error={error} onRetry={refetch} /></li>}
        {!data && !error && Array.from({ length: PANEL_ROWS }, (_, i) => (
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
        {data && data.total > PANEL_ROWS && <AllRows dimension={dimension} total={data.total} />}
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
  const before = isCounted(dimension) ? row.previousEvents : row.previousVisitors
  return (
    <li>
      <BarRow
        name={<>{name} {rest && <span className="text-muted-foreground">{rest}</span>}</>}
        share={amount / most}
        isActive={isActive}
        isContained={isFull}
        onClick={filter ? () => toggle(filter) : undefined}
      >
        {filter && (
          <HugeiconsIcon
            icon={FilterIcon}
            strokeWidth={2}
            aria-hidden
            className={cn(
              'relative size-4 shrink-0 opacity-0 transition-[opacity,translate] duration-150 group-hover:translate-x-0 group-hover:opacity-70 group-focus-visible:translate-x-0 group-focus-visible:opacity-70',
              isActive ? 'translate-x-0 opacity-100 group-hover:opacity-100' : 'motion-safe:translate-x-1',
            )}
          />
        )}
        {isFull && isPage(dimension) && (
          <>
            <Cell className="w-16" unit="views">{count(row.pageviews)}</Cell>
            <Cell className="w-16" unit="in view">{row.engagedSeconds !== null && duration(row.engagedSeconds)}</Cell>
            <Cell className="w-14" unit="scrolled">{row.scrollPercent !== null && percent(row.scrollPercent / 100)}</Cell>
          </>
        )}
        <Change now={amount} before={before} className="text-muted-foreground relative hidden w-17 shrink-0 justify-end text-xs sm:inline-flex" />
        <span className={cn('relative shrink-0 pr-2.5 text-right font-medium tabular-nums', isFull ? 'w-17' : 'min-w-11')}>
          <TextMorph value={amount} />
          <span className="sr-only">{isCounted(dimension) ? ' times' : ' visitors'}</span>
        </span>
      </BarRow>
    </li>
  )
}

/** One of the extra numbers of a page. The words above the columns aren't read out, so each says what it is. */
function Cell({ unit, className, children }: { unit: string; className: string; children: ReactNode }) {
  return (
    <span className={cn('text-muted-foreground relative hidden text-right tabular-nums sm:block', className)}>
      {children || <span aria-hidden>–</span>}
      <span className="sr-only">{children ? ` ${unit}` : 'Not measured'}</span>
    </span>
  )
}

/** The whole list, with search. */
function AllRows({ dimension, total }: { dimension: Dimension; total: number }) {
  const { source, query, compare } = useReport()
  const preload = usePreload()
  const [isOpen, setOpen] = useState(false)
  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="sm" className="-ml-2.5" />} {...preload(searchQuery(source, query, dimension, { limit: PAGE, compare }))}>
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
  const { data, error, refetch, isPlaceholderData } = useQuery(searchQuery(source, query, dimension, { limit, search, compare }))
  const isSearchedHere = search !== '' && isTranslated(dimension)
  const rows = isSearchedHere ? data?.rows.filter(({ value }) => matches(dimension, value, search)) : data?.rows
  const most = Math.max(1, ...(rows?.map((row) => amountOf(dimension, row)) ?? []))
  const left = data && !isSearchedHere ? data.total - data.rows.length : 0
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
        {!data && error && <li className="row-span-2"><LoadError error={error} onRetry={refetch} /></li>}
        {rows?.map((row) => <ListRow key={row.value} dimension={dimension} row={row} most={most} isFull />)}
        {rows?.length === 0 && <li className="text-muted-foreground flex items-center px-2.5">Nothing matches “{text}”</li>}
      </ul>
      {left > 0 && limit < MAX_ROWS && (
        <Button variant="secondary" className="mt-4 w-full" onClick={() => setLimit(Math.min(limit + PAGE, MAX_ROWS))}>
          Show {count(Math.min(PAGE, left))} more
        </Button>
      )}
      {left > 0 && limit >= MAX_ROWS && (
        <p className="text-muted-foreground mt-4 px-2.5">{count(left)} more aren't shown. Search to find them.</p>
      )}
    </SheetBody>
  )
}
