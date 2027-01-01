import { Calendar03Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useState } from 'react'
import type { DateRange } from 'react-day-picker'
import { Button } from '@/components/ui/cubby-ui/button'
import { Calendar } from '@/components/ui/cubby-ui/calendar/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/cubby-ui/popover'
import { Switch } from '@/components/ui/cubby-ui/switch/switch'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { PERIODS, periodLabel } from '@/lib/period'
import { POPUP } from '@/lib/popup'
import { cn } from '@/lib/utils'
import type { Period } from '@/server/query'

type Props = {
  period: Period
  onChange: (period: Period) => void
  /** Left out, there's no switch for it. */
  compare?: { isOn: boolean; onChange: (isOn: boolean) => void }
}

const toDate = (day: string) => new Date(`${day}T00:00`)
const toDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function PeriodPicker({ period, onChange, compare }: Props) {
  const [isOpen, setOpen] = useState(false)
  const [draft, setDraft] = useState<DateRange | undefined>()
  const choose = (next: Period) => {
    onChange(next)
    setOpen(false)
  }
  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) setDraft(typeof period === 'object' ? { from: toDate(period.from), to: toDate(period.to) } : undefined)
      }}
    >
      <PopoverTrigger render={<Button variant="secondary" leadingIcon={<HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} />} />}>
        <TextMorph value={periodLabel(period)} />
      </PopoverTrigger>
      <PopoverContent {...POPUP} align="end" className="w-auto max-w-[calc(100vw-1.5rem)]" viewportClassName="p-0">
        <div className="flex flex-col sm:flex-row">
          <div role="group" aria-label="Periods" className="grid grid-cols-2 gap-0.5 p-2 sm:w-44 sm:grid-cols-1">
            {PERIODS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={period === value}
                onClick={() => choose(value)}
                className={cn(
                  'focus-visible:outline-ring hover:bg-surface-hover active:bg-surface-active h-9 cursor-pointer rounded-lg px-3 text-left text-sm focus-visible:outline-2',
                  period === value && 'bg-primary text-primary-foreground hover:bg-primary font-semibold',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="border-border flex flex-col border-t p-2 sm:border-t-0 sm:border-l">
            <Calendar
              framed={false}
              mode="range"
              selected={draft}
              defaultMonth={draft?.from}
              disabled={{ after: new Date() }}
              onSelect={(range, day) => {
                // The first click starts a new range, the second ends it.
                const isStart = !draft?.from || !!draft.to
                const next = isStart ? { from: day, to: undefined } : range
                setDraft(next)
                if (next?.from && next.to) choose({ from: toDay(next.from), to: toDay(next.to) })
              }}
            />
            <p className="text-muted-foreground px-3 pb-1 text-xs" aria-live="polite">
              {draft?.from && !draft.to ? 'Now pick the last day' : 'Pick the first and last day'}
            </p>
          </div>
        </div>
        {compare && (
          <label className="border-border flex cursor-pointer items-center justify-between gap-4 border-t px-5 py-3 text-sm">
            Compare with the period before
            <Switch checked={compare.isOn} onCheckedChange={compare.onChange} />
          </label>
        )}
      </PopoverContent>
    </Popover>
  )
}
