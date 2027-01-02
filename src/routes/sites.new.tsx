import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent } from 'react'
import { AppHeader } from '@/components/app-header'
import { InstallScript } from '@/components/install-script'
import { Slab } from '@/components/slab'
import { TimeZoneSelect } from '@/components/time-zone-select'
import { Button } from '@/components/ui/cubby-ui/button'
import { Input } from '@/components/ui/cubby-ui/input'
import { Label } from '@/components/ui/cubby-ui/label'
import { createSite } from '@/functions/sites'
import { APP_NAME } from '@/lib/app'
import type { SiteInfo } from '@/server/settings'

export const Route = createFileRoute('/sites/new')({
  head: () => ({ meta: [{ title: `Add site · ${APP_NAME}` }] }),
  component: NewSite,
})

function NewSite() {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [timeZone, setTimeZone] = useState('UTC')
  useEffect(() => setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'), [])
  const [site, setSite] = useState<SiteInfo | null>(null)
  const create = useMutation({
    mutationFn: () => createSite({ data: { name, domain, timeZone } }),
    onSuccess: (made) => {
      setSite(made)
      void queryClient.invalidateQueries({ queryKey: ['sites'] })
      void queryClient.invalidateQueries({ queryKey: ['glance'] })
      void queryClient.invalidateQueries({ queryKey: ['own-sites'] })
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate()
  }
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-2xl px-4 pt-8 sm:px-6">
        <h1 className="text-figure font-semibold">{site ? `Now put this on every page of ${site.domain}` : 'Add a site'}</h1>
        {site ? (
          <>
            <p className="text-muted-foreground mt-2 max-w-[60ch]">In the head of the page. It counts visits by itself, also when your app changes pages without loading them.</p>
            <Slab className="mt-6 p-5 sm:p-6">
              <InstallScript siteId={site.id} domain={site.domain} />
            </Slab>
          </>
        ) : (
          <Slab className="mt-6 p-5 sm:p-6">
            <form onSubmit={submit} className="grid gap-5">
              <div className="grid gap-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="My app" required maxLength={100} autoFocus />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="domain">Domain</Label>
                <Input id="domain" value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" required inputMode="url" autoCapitalize="none" spellCheck={false} aria-describedby="domain-about" aria-invalid={create.isError} />
                <p id="domain-about" className="text-muted-foreground text-xs">Visits from other addresses aren't counted. Its subdomains are.</p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="zone">Time zone</Label>
                <TimeZoneSelect id="zone" value={timeZone} onChange={setTimeZone} />
                <p className="text-muted-foreground text-xs">Decides when a day starts.</p>
              </div>
              {create.isError && <p role="alert" className="text-danger-foreground">The site wasn't added. Check that the domain is one, such as example.com.</p>}
              <Button type="submit" size="lg" disabled={create.isPending || !name.trim() || !domain.trim()} className="justify-self-start">
                {create.isPending ? 'Adding' : 'Add site'}
              </Button>
            </form>
          </Slab>
        )}
      </main>
    </>
  )
}
