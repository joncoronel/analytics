import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/cubby-ui/button'
import { message } from '@/lib/message'
import { changeOwnVisits, useIsLeftOut, type OwnSite } from '@/lib/own-visits'

/** Whether your own visits to a site count in this browser, and the button that changes it. */
export function OwnVisitsButton({ site }: { site: OwnSite }) {
  const isLeftOut = useIsLeftOut(site.id)
  const change = useMutation({
    mutationFn: () => changeOwnVisits(site, !isLeftOut),
    onSuccess: (isDone) => {
      if (isDone) return
      message.error({
        title: `That didn't work on ${site.name}`,
        description: 'Check that its page opened and has the newest script. That can take an hour after an update.',
      })
    },
  })
  if (!site.isTracked) return <span className="text-muted-foreground">No visits yet</span>
  return (
    <span className="flex flex-wrap items-center justify-end gap-y-1">
      <span className="text-muted-foreground" aria-live="polite">{isLeftOut && <span className="mr-3">Not counted</span>}</span>
      <Button
        variant={isLeftOut ? 'ghost' : 'secondary'}
        disabled={change.isPending}
        onClick={() => change.mutate()}
        aria-label={`${isLeftOut ? 'Count me again' : "Don't count me"} on ${site.name}`}
      >
        {change.isPending ? 'Waiting for the site' : isLeftOut ? 'Count me again' : "Don't count me"}
      </Button>
    </span>
  )
}
