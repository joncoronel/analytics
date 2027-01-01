import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon, FilterHorizontalIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { useDeferredValue, useState } from 'react'
import { Button } from '@/components/ui/cubby-ui/button'
import { Input } from '@/components/ui/cubby-ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/cubby-ui/popover'
import { ScrollArea } from '@/components/ui/cubby-ui/scroll-area/scroll-area'
import { Skeleton } from '@/components/ui/cubby-ui/skeleton/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/cubby-ui/toggle-group'
import { DIMENSIONS, filterWords, valueLabel } from '@/lib/dimensions'
import { count } from '@/lib/format'
import { breakdownQuery } from '@/lib/queries'
import type { Filter } from '@/server/query'
import { useReport } from './report-context'

const CHOICES = ['source', 'channel', 'page', 'entry', 'country', 'city', 'device', 'browser', 'os', 'event', 'campaign'] as const
type Choice = (typeof CHOICES)[number]

/** The filters that are on. Each says what it does, and goes away with a click. */
export function FilterChips() {
  const { filters, toggle, change } = useReport()
  if (filters.length === 0) return null
  return (
    <ul aria-label="Filters" className="flex flex-wrap items-center gap-2">
      {filters.map((filter) => {
        const { subject, operator, values } = filterWords(filter)
        return (
          <li key={JSON.stringify(filter)} className="transition-[opacity,scale] duration-200 ease-out-cubic starting:scale-95 starting:opacity-0">
            <Button
              variant="primary"
              size="sm"
              onClick={() => toggle(filter)}
              className="group rounded-full"
              trailingIcon={<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2.5} className="opacity-70 transition-opacity group-hover:opacity-100" />}
            >
              <span className="opacity-75">{subject} {operator}</span> <span className="inline-block max-w-[min(20rem,45vw)] truncate align-bottom">{values}</span>
              <span className="sr-only">Remove this filter</span>
            </Button>
          </li>
        )
      })}
      {filters.length > 1 && (
        <li>
          <Button variant="ghost" size="sm" onClick={() => change({ filters: undefined })}>
            Clear all
          </Button>
        </li>
      )}
    </ul>
  )
}

export function AddFilter() {
  const { filters } = useReport()
  const [isOpen, setOpen] = useState(false)
  const [choice, setChoice] = useState<Choice | null>(null)
  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) setChoice(null)
      }}
    >
      <PopoverTrigger render={<Button variant="secondary" disabled={filters.length >= 10} leadingIcon={<HugeiconsIcon icon={FilterHorizontalIcon} strokeWidth={2} />} />}>
        Filter
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72" viewportClassName="p-2">
        {choice ? (
          <PickValue choice={choice} onBack={() => setChoice(null)} onDone={() => setOpen(false)} />
        ) : (
          <ul aria-label="Filter by">
            {CHOICES.map((value) => (
              <li key={value}>
                <button
                  type="button"
                  onClick={() => setChoice(value)}
                  className="hover:bg-surface-hover active:bg-surface-active focus-visible:outline-ring flex h-9 w-full cursor-pointer items-center justify-between rounded-lg px-3 focus-visible:outline-2"
                >
                  {DIMENSIONS[value].one}
                  <HugeiconsIcon icon={ArrowRight01Icon} className="text-muted-foreground size-4" strokeWidth={2} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

function PickValue({ choice, onBack, onDone }: { choice: Choice; onBack: () => void; onDone: () => void }) {
  const { source, query, toggle } = useReport()
  const [operator, setOperator] = useState<Filter['operator']>('is')
  const [text, setText] = useState('')
  const search = useDeferredValue(text.trim())
  // Names and values differ for places, so those are searched here and not by the server.
  const isTranslated = choice === 'country' || choice === 'event' || choice === 'device'
  const { data } = useQuery(
    breakdownQuery(source, query, choice, isTranslated ? { limit: 300 } : { limit: 50, search }),
  )
  const rows = data?.rows.filter(
    ({ value }) => !isTranslated || valueLabel(choice, value).name.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-1" leadingIcon={<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />}>
          {DIMENSIONS[choice].one}
        </Button>
        <ToggleGroup
          size="sm"
          value={[operator]}
          onValueChange={([next]) => next && setOperator(next as Filter['operator'])}
          aria-label="Keep or leave out"
        >
          <ToggleGroupItem value="is">is</ToggleGroupItem>
          <ToggleGroupItem value="is_not">is not</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Search" aria-label={`Search ${DIMENSIONS[choice].title.toLowerCase()}`} autoFocus />
      <ScrollArea className="max-h-72">
      <ul aria-label={DIMENSIONS[choice].title}>
        {!rows && Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="my-1.5 h-6 rounded-md" />)}
        {rows?.map(({ value, visitors }) => {
          const { name, rest } = valueLabel(choice, value)
          return (
            <li key={value}>
              <button
                type="button"
                onClick={() => {
                  toggle({ operator, values: [value], dimension: choice })
                  onDone()
                }}
                className="hover:bg-surface-hover active:bg-surface-active focus-visible:outline-ring flex min-h-9 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-left focus-visible:outline-2"
              >
                <span className="truncate">
                  {name} {rest && <span className="text-muted-foreground">{rest}</span>}
                </span>
                <span className="text-muted-foreground tabular-nums">{count(visitors)}</span>
              </button>
            </li>
          )
        })}
        {rows?.length === 0 && <li className="text-muted-foreground px-3 py-4">Nothing found in this period</li>}
      </ul>
      </ScrollArea>
    </div>
  )
}
