import { Delete02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { InstallScript } from '@/components/install-script'
import { OwnVisitsButton } from '@/components/own-visits'
import { ErrorPart } from '@/components/page-states'
import { useReport } from '@/components/report-context'
import { Slab } from '@/components/slab'
import { TimeZoneSelect } from '@/components/time-zone-select'
import { AlertDialog, AlertDialogBody, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/cubby-ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/cubby-ui/button'
import { Copy } from '@/components/copy'
import { Input } from '@/components/ui/cubby-ui/input'
import { Label } from '@/components/ui/cubby-ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/cubby-ui/select'
import { Switch } from '@/components/ui/cubby-ui/switch/switch'
import { createShare, deleteShare, deleteSite, sendReportNow, updateSite } from '@/functions/sites'
import { filterWords } from '@/lib/dimensions'
import { dayFull } from '@/lib/format'
import { message } from '@/lib/message'
import { useOrigin } from '@/lib/origin'
import { useIsLeftOut } from '@/lib/own-visits'
import { POPUP } from '@/lib/popup'
import { ownSitesQuery, sharesQuery, siteQuery } from '@/lib/queries'
import { MAX_SHARE_FILTERS } from '@/server/query'
import type { Share, SiteInfo, SiteSettings } from '@/server/settings'

export const Route = createFileRoute('/sites/$siteId/settings')({
  loader: async ({ context: { queryClient }, params }) => {
    await Promise.all([queryClient.ensureQueryData(sharesQuery(params.siteId)), queryClient.ensureQueryData(ownSitesQuery)])
  },
  component: SettingsPage,
  errorComponent: ErrorPart,
})

function useSave(siteId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (changes: Partial<SiteSettings>) => updateSite({ data: { siteId, changes } }),
    onSuccess: (site) => {
      if (site) queryClient.setQueryData(siteQuery(siteId).queryKey, site)
      // Another name, domain or time zone shows up everywhere.
      return queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'site' })
    },
    onError: () => message.error({ title: "That wasn't saved", description: 'Check what you typed and try again.' }),
  })
}

function SettingsPage() {
  const { siteId } = Route.useParams()
  const { data: site } = useSuspenseQuery(siteQuery(siteId))
  if (!site) return null
  return (
    <Slab className="divide-border divide-y" key={siteId}>
      <Part title="Tracking script" about="One line in the head of every page.">
        <InstallScript siteId={siteId} domain={site.domain} />
      </Part>
      <General site={site} />
      <Uptime site={site} />
      <Mail site={site} />
      <Shares site={site} />
      <OwnVisits siteId={siteId} />
      <Part title="Export" about="Every visit and event, as a CSV file.">
        <a href={`/api/sites/${siteId}/export?period=all`} download className={buttonVariants({ variant: 'secondary' })}>
          Download everything
        </a>
      </Part>
      <Remove site={site} />
    </Slab>
  )
}

/** What it is at the left, and what you can do at the right. */
function Part({ id, title, about, children }: { id?: string; title: string; about: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 grid gap-x-12 gap-y-4 p-5 sm:p-7 lg:grid-cols-[16rem_1fr]">
      <div>
        <h2 className="text-title font-semibold">{title}</h2>
        <p className="text-muted-foreground mt-1 max-w-[40ch]">{about}</p>
      </div>
      <div className="min-w-0 [&>*:first-child]:mt-0">{children}</div>
    </section>
  )
}

function OwnVisits({ siteId }: { siteId: string }) {
  const { data: sites } = useSuspenseQuery(ownSitesQuery)
  const site = sites.find(({ id }) => id === siteId)
  const isLeftOut = useIsLeftOut(siteId)
  return (
    <Part title="Your own visits" about="They count like anyone's, unless you leave them out. Each browser has its own choice.">
      {site && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {isLeftOut && <span>Not counted in this browser</span>}
          <OwnVisitsButton site={site} />
        </div>
      )}
      <p className="text-muted-foreground mt-3">
        <Link to="/your-visits" className="text-foreground font-medium underline">Do it for all your sites</Link>
      </p>
    </Part>
  )
}

function General({ site }: { site: SiteInfo }) {
  const [name, setName] = useState(site.name)
  const [domain, setDomain] = useState(site.domain)
  const [timeZone, setTimeZone] = useState(site.timeZone)
  const save = useSave(site.id)
  const isChanged = name !== site.name || domain !== site.domain || timeZone !== site.timeZone
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate({ name, domain, timeZone }, { onSuccess: (saved) => saved && setDomain(saved.domain) })
  }
  return (
    <Part title="Site" about="A new time zone adds up every day again, which takes a few minutes.">
      <form onSubmit={submit} className="grid max-w-md gap-4">
        <div className="grid gap-2">
          <Label htmlFor="name">Name</Label>
          <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="domain">Domain</Label>
          <Input id="domain" value={domain} onChange={(event) => setDomain(event.target.value)} required autoCapitalize="none" spellCheck={false} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="zone">Time zone</Label>
          <TimeZoneSelect id="zone" value={timeZone} onChange={setTimeZone} />
        </div>
        <Button type="submit" disabled={!isChanged || save.isPending} className="justify-self-start">
          {save.isPending ? 'Saving' : 'Save'}
        </Button>
      </form>
    </Part>
  )
}

function Uptime({ site }: { site: SiteInfo }) {
  const save = useSave(site.id)
  const origin = useOrigin()
  const path = `/status/${site.domain}`
  return (
    <Part id="uptime" title="Uptime" about="Whether your site answers when somebody opens it.">
      <div className="-mt-2 max-w-md">
        <Toggle label="Check the site" about="Asks for the home page every 5 minutes" isOn={site.uptimeCheck} isOff={false} onChange={(uptimeCheck) => save.mutate({ uptimeCheck })} />
        <Toggle label="Public status page" about="Shows everyone if it's up, and past outages" isOn={site.statusPage} isOff={!site.uptimeCheck && !site.statusPage} onChange={(statusPage) => save.mutate({ statusPage })} />
        {site.statusPage && (<>
          <p className="bg-muted mt-2 flex items-center gap-2 rounded-2xl py-1.5 pr-2 pl-4">
            <a href={path} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-medium underline">{origin.replace(/^https?:\/\//, '')}{path}</a>
            <Copy content={`${origin}${path}`} aria-label="Copy the address of the status page" />
          </p>
          <p className="text-muted-foreground mt-2 text-xs">It can also be at status.{site.domain}, once you connect that to this app. The README says how.</p>
        </>)}
      </div>
    </Part>
  )
}

function Mail({ site }: { site: SiteInfo }) {
  const save = useSave(site.id)
  const [text, setText] = useState(site.recipients.join(', '))
  const recipients = text.split(/[,\s]+/).filter(Boolean)
  const isChanged = recipients.join() !== site.recipients.join()
  const hasNone = site.recipients.length === 0
  const send = useMutation({
    mutationFn: () => sendReportNow({ data: { siteId: site.id } }),
    onSuccess: () => message.success({ title: 'The report is on its way', description: `To ${site.recipients.join(', ')}. Look in spam too.` }),
    onError: () => message.error({ title: "The report wasn't sent", description: 'Check the addresses and try again.' }),
  })
  return (
    <Part title="Emails" about="Reports, and a warning when something is off.">
      <form
        className="max-w-md"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate({ recipients })
        }}
      >
        <Label htmlFor="recipients">Send to</Label>
        <div className="mt-2 flex gap-2">
          <Input id="recipients" value={text} onChange={(event) => setText(event.target.value)} placeholder="you@example.com" inputMode="email" autoCapitalize="none" spellCheck={false} />
          <Button type="submit" variant="secondary" disabled={!isChanged || save.isPending}>Save</Button>
        </div>
      </form>
      <div className="mt-4 max-w-md">
        <Toggle label="Every Monday" about="The week before" isOn={site.weeklyReport} isOff={hasNone} onChange={(weeklyReport) => save.mutate({ weeklyReport })} />
        <Toggle label="Every 1st of the month" about="The month before" isOn={site.monthlyReport} isOff={hasNone} onChange={(monthlyReport) => save.mutate({ monthlyReport })} />
        <Toggle label="When the site is down" about={site.uptimeCheck ? 'And when it\'s back' : 'Turn on the check above first'} isOn={site.uptimeAlert} isOff={hasNone || !site.uptimeCheck} onChange={(uptimeAlert) => save.mutate({ uptimeAlert })} />
        <Limit label="When it gets busy" before="More than" after="people at once" first={50} value={site.spikeAlert} isOff={hasNone} onChange={(spikeAlert) => save.mutate({ spikeAlert })} />
        <Limit label="When visits stop" before="None for" after="hours" first={24} most={720} value={site.quietAlert} isOff={hasNone} onChange={(quietAlert) => save.mutate({ quietAlert })} />
        {hasNone ? (
          <p className="text-muted-foreground mt-3 text-xs">Add an address first.</p>
        ) : (
          <Button variant="secondary" className="mt-3" disabled={isChanged || send.isPending} onClick={() => send.mutate()}>
            {send.isPending ? 'Sending' : 'Send a report now'}
          </Button>
        )}
      </div>
    </Part>
  )
}

type ToggleProps = { label: string; about?: ReactNode; isOn: boolean; isOff: boolean; onChange: (isOn: boolean) => void }
function Toggle({ label, about, isOn, isOff, onChange }: ToggleProps) {
  const id = useId()
  return (
    <div className="flex min-h-14 items-center justify-between gap-6">
      <div>
        <label htmlFor={id} className="cursor-pointer font-medium">{label}</label>
        {about && <div className="text-muted-foreground text-xs">{about}</div>}
      </div>
      <Switch id={id} checked={isOn} disabled={isOff} onCheckedChange={onChange} />
    </div>
  )
}

/** A warning that needs a number. The number is there once it's on. */
function Limit({ label, before, after, first, most = 100_000, value, isOff, onChange }: { label: string; before: string; after: string; first: number; most?: number; value: number | null; isOff: boolean; onChange: (value: number | null) => void }) {
  const [draft, setDraft] = useState(String(value ?? first))
  useEffect(() => setDraft(String(value ?? first)), [value, first])
  const keep = () => {
    const number = Math.round(Number(draft))
    if (number >= 1 && number <= most) {
      if (number !== value) onChange(number)
    } else setDraft(String(value ?? first))
  }
  return (
    <Toggle
      label={label}
      isOn={value !== null}
      isOff={isOff}
      onChange={(isOn) => onChange(isOn ? first : null)}
      about={
        value === null ? (
          `${before} ${first} ${after}`
        ) : (
          <span className="flex items-center gap-2 pt-1">
            {before}
            <Input aria-label={`${label}: ${before} … ${after}`} className="h-8 w-20 text-center tabular-nums" inputMode="numeric" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={keep} onKeyDown={(event) => event.key === 'Enter' && keep()} />
            {after}
          </span>
        )
      }
    />
  )
}

const ENDS = [
  { value: '0', label: 'Never ends' },
  { value: '7', label: 'Ends in 7 days' },
  { value: '30', label: 'Ends in 30 days' },
  { value: '90', label: 'Ends in 90 days' },
]

function Shares({ site }: { site: SiteInfo }) {
  const { filters } = useReport()
  const { data: shares } = useSuspenseQuery(sharesQuery(site.id))
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['shares', site.id] })
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [days, setDays] = useState('0')
  const [withFilters, setWithFilters] = useState(true)
  const origin = useOrigin()
  const create = useMutation({
    mutationFn: () =>
      createShare({
        data: {
          siteId: site.id,
          name: name.trim() || site.name,
          password: password || null,
          expires: Number(days) ? Date.now() + Number(days) * 86_400_000 : null,
          filters: withFilters ? filters : [],
        },
      }),
    onSuccess: () => {
      setName('')
      setPassword('')
      return refresh()
    },
    onError: () => message.error({ title: "The link wasn't made", description: 'Check your connection and try again.' }),
  })
  const hasTooMany = withFilters && filters.length > MAX_SHARE_FILTERS
  return (
    <Part title="Shared links" about="Anyone with a link can look at this site's numbers, and change nothing.">
      {shares.length > 0 && (
        <ul className="divide-border border-border mb-6 divide-y border-b" aria-label="Links">
          {shares.map((share) => (
            <li key={share.token} className="flex items-center gap-3 py-3 first:pt-0">
              <div className="min-w-0 flex-1">
                <a href={`/share/${share.token}`} target="_blank" rel="noreferrer" className="font-medium underline decoration-transparent transition-[text-decoration-color] hover:decoration-current">{share.name}</a>
                <p className="text-muted-foreground truncate text-xs">
                  {[
                    share.hasPassword ? 'With a password' : 'Open to anyone with the link',
                    share.expires && `until ${dayFull(new Date(share.expires).toISOString().slice(0, 10))}`,
                    ...share.filters.map((filter) => Object.values(filterWords(filter)).join(' ')),
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              <Copy content={`${origin}/share/${share.token}`} aria-label={`Copy the link ${share.name}`} />
              <RemoveShare share={share} onRemoved={refresh} />
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid max-w-md gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate()
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="share-name">Name on the page</Label>
          <Input id="share-name" value={name} onChange={(event) => setName(event.target.value)} placeholder={site.name} maxLength={100} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="share-password">Password, if you want one</Label>
            <Input id="share-password" type="text" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={200} placeholder="None" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="share-end">How long</Label>
            <Select items={ENDS} value={days} onValueChange={(next) => next && setDays(next)}>
              <SelectTrigger id="share-end" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent {...POPUP}>{ENDS.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        {filters.length > 0 && (
          <label className="flex cursor-pointer items-center justify-between gap-4">
            <span>
              Only the visits you filtered
              <span className="text-muted-foreground block text-xs">{filters.map((filter) => Object.values(filterWords(filter)).join(' ')).join(', ')}</span>
            </span>
            <Switch checked={withFilters} onCheckedChange={setWithFilters} />
          </label>
        )}
        {hasTooMany && (
          <p role="status" className="text-warning-foreground">A link keeps {MAX_SHARE_FILTERS} filters at most. Take {filters.length - MAX_SHARE_FILTERS} off at the top, or turn this off.</p>
        )}
        <Button type="submit" variant="secondary" disabled={create.isPending || hasTooMany} className="justify-self-start">Make a link</Button>
      </form>
    </Part>
  )
}

function RemoveShare({ share, onRemoved }: { share: Share; onRemoved: () => Promise<void> }) {
  const [isOpen, setOpen] = useState(false)
  const remove = useMutation({
    mutationFn: () => deleteShare({ data: { token: share.token } }),
    onSuccess: async () => {
      setOpen(false)
      await onRemoved()
    },
    onError: () => message.error({ title: "The link wasn't deleted", description: 'It still works. Try again in a moment.' }),
  })
  return (
    <AlertDialog open={isOpen} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="ghost" size="icon" aria-label={`Delete the link ${share.name}`} />}>
        <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete the link {share.name}?</AlertDialogTitle>
          <AlertDialogDescription>It stops working for everyone who has it. A new link has another address.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="secondary" />}>Keep it</AlertDialogClose>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending ? 'Deleting' : 'Delete the link'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Remove({ site }: { site: SiteInfo }) {
  const [typed, setTyped] = useState('')
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const remove = useMutation({
    mutationFn: () => deleteSite({ data: { siteId: site.id } }),
    onSuccess: async () => {
      // Or the first screen would show it once more.
      queryClient.removeQueries({ queryKey: ['glance'] })
      await navigate({ to: '/' })
      queryClient.removeQueries({ queryKey: ['site', site.id] })
      await queryClient.invalidateQueries()
      message.success({ title: `${site.name} is deleted` })
    },
    onError: () => message.error({ title: "The site wasn't deleted", description: 'Try again in a moment.' }),
  })
  return (
    <Part title="Delete site" about="Its numbers go with it, for good.">
      <AlertDialog onOpenChange={() => setTyped('')}>
        <AlertDialogTrigger render={<Button variant="destructive-soft" />}>Delete {site.name}</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {site.name} and all its numbers?</AlertDialogTitle>
            <AlertDialogDescription>This can't be undone. Export them first if you may want them later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogBody>
            <Label htmlFor="confirm">Type {site.name} to confirm</Label>
            <Input id="confirm" className="mt-2" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
          </AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" />}>Keep it</AlertDialogClose>
            <Button variant="destructive" disabled={typed.trim() !== site.name || remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? 'Deleting' : 'Delete for good'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Part>
  )
}
