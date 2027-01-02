import { Delete02Icon, Flag02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/cubby-ui/button'
import { Input } from '@/components/ui/cubby-ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/cubby-ui/popover'
import { addNote, deleteNote } from '@/functions/sites'
import { dayShort } from '@/lib/format'
import { message } from '@/lib/message'
import { POPUP } from '@/lib/popup'
import { overviewQuery } from '@/lib/queries'
import { useReport } from './report-context'

/** Notes say what happened on a day, such as a launch. They show as flags under the chart. */
export function NoteButton({ siteId }: { siteId: string }) {
  const { source, query, compare, interval } = useReport()
  const { data } = useQuery(overviewQuery(source, query, compare, interval))
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['overview', source] })
  const failed = (title: string) => () => message.error({ title, description: 'Check your connection and try again.' })
  const [text, setText] = useState('')
  const [date, setDate] = useState<string>()
  const day = date ?? data?.to ?? ''
  const add = useMutation({
    mutationFn: () => addNote({ data: { siteId, date: day, text: text.trim() } }),
    onSuccess: () => {
      setText('')
      return refresh()
    },
    onError: failed("The note wasn't saved"),
  })
  const remove = useMutation({ mutationFn: (id: number) => deleteNote({ data: { siteId, id } }), onSuccess: refresh, onError: failed("The note wasn't deleted") })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim() && day) add.mutate()
  }
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" leadingIcon={<HugeiconsIcon icon={Flag02Icon} strokeWidth={2} />} />}>
        Notes
      </PopoverTrigger>
      <PopoverContent {...POPUP} align="end" className="w-80">
        <form onSubmit={submit} className="flex flex-col gap-2">
          <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="What happened? Launched v2" aria-label="Note" maxLength={500} />
          <div className="flex gap-2">
            <Input type="date" value={day} max={data?.to} onChange={(event) => setDate(event.target.value)} aria-label="Day" />
            <Button type="submit" disabled={!text.trim() || !day || add.isPending}>Add</Button>
          </div>
        </form>
        {data && data.notes.length > 0 && (
          <ul className="border-border mt-3 border-t pt-2" aria-label="Notes in this period">
            {data.notes.map((note) => (
              <li key={note.id} className="flex items-center gap-2 py-0.5">
                <span className="text-muted-foreground w-13 shrink-0 text-xs">{dayShort(note.date)}</span>
                <span className="min-w-0 flex-1 truncate" title={note.text}>{note.text}</span>
                <Button variant="ghost" size="icon_sm" aria-label={`Delete note: ${note.text}`} onClick={() => remove.mutate(note.id)}>
                  <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
