import { useMemo } from 'react'
import { Select, SelectContent, SelectEmpty, SelectFilter, SelectInput, SelectItem, SelectList, SelectTrigger, SelectValue } from '@/components/ui/cubby-ui/select'
import { POPUP } from '@/lib/popup'

const name = (zone: string) => zone.replaceAll('_', ' ')

export function TimeZoneSelect({ value, onChange, id }: { value: string; onChange: (value: string) => void; id?: string }) {
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf('timeZone')
    return [...new Set(['UTC', value, ...all])].map((zone) => ({ value: zone, label: name(zone) }))
  }, [value])
  return (
    <SelectFilter>
      <Select items={zones} value={value} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent {...POPUP}>
          <SelectInput placeholder="Search for a city" aria-label="Search time zones" />
          <SelectEmpty>No time zone has that name</SelectEmpty>
          <SelectList>
            {zones.map((zone) => (
              <SelectItem key={zone.value} value={zone.value}>
                {zone.label}
              </SelectItem>
            ))}
          </SelectList>
        </SelectContent>
      </Select>
    </SelectFilter>
  )
}
