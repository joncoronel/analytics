import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/cubby-ui/button'
import { message } from '@/lib/message'
import { changeOwnVisits, useIsLeftOut, type OwnSite } from '@/lib/own-visits'

/** Stops or starts counting your own visits to a site, in this browser. */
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
  const words = change.isPending ? 'Waiting for the site' : isLeftOut ? 'Count me again' : "Don't count me"
  return (
    <>
      <Button
        variant={isLeftOut ? 'ghost' : 'secondary'}
        disabled={change.isPending}
        focusableWhenDisabled
        onClick={() => change.mutate()}
        aria-label={`${words}: ${site.name}`}
      >
        {words}
      </Button>
      <span className="sr-only" aria-live="polite">
        {change.data && (isLeftOut ? 'Not counted in this browser' : 'Counted again')}
      </span>
    </>
  )
}
