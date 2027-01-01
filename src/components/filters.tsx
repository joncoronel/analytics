import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon, FilterHorizontalIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { useDeferredValue, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/cubby-ui/button'
import { Input } from '@/components/ui/cubby-ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/cubby-ui/popover'
import { ScrollArea } from '@/components/ui/cubby-ui/scroll-area/scroll-area'
import { Skeleton } from '@/components/ui/cubby-ui/skeleton/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/cubby-ui/toggle-group'
import { TransitionPanel, TransitionPanelView } from '@/components/ui/cubby-ui/transition-panel'
import { DIMENSIONS, filterWords, valueLabel } from '@/lib/dimensions'
import { count } from '@/lib/format'
import { POPUP } from '@/lib/popup'
import { usePreload } from '@/lib/preload'
import { breakdownQuery, type Source } from '@/lib/queries'
import type { Filter, Query } from '@/server/query'
import { useReport } from './report-context'

const CHOICES = ['source', 'channel', 'page', 'entry', 'country', 'city', 'device', 'browser', 'os', 'event', 'campaign'] as const
type Choice = (typeof CHOICES)[number]

// Names and values differ for these, so they're searched here and not by the server.
const isTranslated = (choice: Choice) => choice === 'country' || choice === 'event' || choice === 'device'
const valuesQuery = (source: Source, query: Query, choice: Choice, search = '') =>
  breakdownQuery(source, query, choice, isTranslated(choice) ? { limit: 300 } : { limit: 50, search })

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
  const { filters, source, query } = useReport()
  const preload = usePreload()
  const [isOpen, setOpen] = useState(false)
  const [step, setStep] = useState<'choices' | 'values'>('choices')
  // Stays after going back, so the values are still there while they slide away.
  const [choice, setChoice] = useState<Choice | null>(null)
  // A new pick starts with an empty search, also when it's the same one again.
  const [picks, setPicks] = useState(0)
  const chosen = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) {
          setStep('choices')
          setChoice(null)
        }
      }}
    >
      <PopoverTrigger render={<Button variant="secondary" disabled={filters.length >= 10} leadingIcon={<HugeiconsIcon icon={FilterHorizontalIcon} strokeWidth={2} />} />}>
        Filter
      </PopoverTrigger>
      <PopoverContent {...POPUP} align="end" className="w-72" viewportClassName="p-0">
        <TransitionPanel activeKey={step}>
          <TransitionPanelView viewKey="choices" initialFocus={chosen} className="p-2">
            <ul aria-label="Filter by">
              {CHOICES.map((value) => (
                <li key={value}>
                  <button
                    type="button"
                    {...preload(valuesQuery(source, query, value))}
                    onClick={(event) => {
                      chosen.current = event.currentTarget
                      setChoice(value)
                      setPicks(picks + 1)
                      setStep('values')
                    }}
                    className="hover:bg-surface-hover active:bg-surface-active focus-visible:outline-ring flex h-9 w-full cursor-pointer items-center justify-between rounded-lg px-3 focus-visible:outline-2"
                  >
                    {DIMENSIONS[value].one}
                    <HugeiconsIcon icon={ArrowRight01Icon} className="text-muted-foreground size-4" strokeWidth={2} />
                  </button>
                </li>
              ))}
            </ul>
          </TransitionPanelView>
          <TransitionPanelView viewKey="values" initialFocus={search} className="p-2">
            {choice && <PickValue key={picks} choice={choice} searchRef={search} onBack={() => setStep('choices')} onDone={() => setOpen(false)} />}
          </TransitionPanelView>
        </TransitionPanel>
      </PopoverContent>
    </Popover>
  )
}

type PickValueProps = {
  choice: Choice
  searchRef: RefObject<HTMLInputElement | null>
  onBack: () => void
  onDone: () => void
}

function PickValue({ choice, searchRef, onBack, onDone }: PickValueProps) {
  const { source, query, toggle } = useReport()
  const [operator, setOperator] = useState<Filter['operator']>('is')
  const [text, setText] = useState('')
  const search = useDeferredValue(text.trim())
  const { data } = useQuery(valuesQuery(source, query, choice, search))
  const rows = data?.rows.filter(
    ({ value }) => !isTranslated(choice) || valueLabel(choice, value).name.toLowerCase().includes(search.toLowerCase()),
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
      <Input ref={searchRef} value={text} onChange={(event) => setText(event.target.value)} placeholder="Search" aria-label={`Search ${DIMENSIONS[choice].title.toLowerCase()}`} />
      <ScrollArea className="max-h-72">
      <ul aria-label={DIMENSIONS[choice].title}>
        {/* As tall as a full list, so the menu doesn't grow again when the values arrive. */}
        {!rows && Array.from({ length: 8 }, (_, i) => <li key={i} className="flex h-9 items-center"><Skeleton className="h-6 w-full rounded-md" /></li>)}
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
