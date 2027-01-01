import { DEFAULT_PERIOD } from '@/lib/period'
import { AddFilter } from './filters'
import { PeriodPicker } from './period-picker'
import { useReport } from './report-context'

/** Which visits and days the numbers are about. */
export function ReportTools({ hasCompare }: { hasCompare: boolean }) {
  const { period, compare, change } = useReport()
  return (
    <>
      <AddFilter />
      <PeriodPicker
        period={period}
        onChange={(next) => change({ period: next === DEFAULT_PERIOD ? undefined : next })}
        // There's nothing before all time.
        compare={hasCompare && period !== 'all' ? { isOn: compare !== null, onChange: (isOn) => change({ compare: isOn ? undefined : false }) } : undefined}
      />
    </>
  )
}
