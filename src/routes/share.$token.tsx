import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { Logo } from '@/components/app-header'
import { AddFilter, FilterChips } from '@/components/filters'
import { PeriodPicker } from '@/components/period-picker'
import { ReportProvider, useReport } from '@/components/report-context'
import { SiteOverview } from '@/components/site-overview'
import { Slab } from '@/components/slab'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/cubby-ui/button'
import { Input } from '@/components/ui/cubby-ui/input'
import { Label } from '@/components/ui/cubby-ui/label'
import { Skeleton } from '@/components/ui/cubby-ui/skeleton/skeleton'
import { APP_NAME } from '@/lib/app'
import { DEFAULT_PERIOD } from '@/lib/period'
import { SiteSearch } from '@/lib/search'

// Open to everyone, so nothing here may use src/functions: those need you to be signed in.
export const Route = createFileRoute('/share/$token')({
  validateSearch: SiteSearch,
  head: () => ({ meta: [{ title: `Shared numbers · ${APP_NAME}` }] }),
  component: SharedPage,
})

type Shared = { name: string; needsPassword: boolean } | null

function SharedPage() {
  const { token } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const source = useMemo(() => ({ share: token }), [token])
  const change = useCallback(
    (next: Partial<SiteSearch>) => void navigate({ to: '.', search: (old) => ({ ...old, ...next }), replace: true }),
    [navigate],
  )
  const { data: shared, isPending, isError } = useQuery({
    queryKey: ['share', token],
    queryFn: async (): Promise<Shared> => {
      const response = await fetch(`/api/share/${token}`)
      if (response.status === 404) return null
      if (!response.ok) throw new Error('Not answered')
      return (await response.json()) as Shared
    },
    enabled: typeof window !== 'undefined',
  })
  const isOpen = !!shared && !shared.needsPassword
  return (
    <ReportProvider source={source} search={search} change={change}>
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Logo className="size-7 shrink-0" />
        {shared ? <h1 className="text-title truncate font-semibold">{shared.name}</h1> : isPending && <Skeleton className="h-6 w-32 rounded-md" />}
        <div className="ml-auto flex items-center gap-1.5">
          {isOpen && <div className="hidden items-center gap-1.5 sm:flex"><Tools /></div>}
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 pt-2 sm:px-6">
        {isOpen && (
          <>
            <div className="flex items-center gap-1.5 pb-4 sm:hidden"><Tools /></div>
            <div className="pb-4 empty:hidden"><FilterChips /></div>
            <SiteOverview />
          </>
        )}
        {shared?.needsPassword && <Unlock token={token} />}
        {shared === null && (
          <div className="pt-12">
            <h1 className="text-figure font-semibold">This link doesn't work anymore</h1>
            <p className="text-muted-foreground mt-2">It ended, or was taken back. Ask whoever sent it for a new one.</p>
          </div>
        )}
        {isError && <p className="text-muted-foreground pt-12">The page didn't load. Check your connection and refresh.</p>}
      </main>
    </ReportProvider>
  )
}

function Tools() {
  const { period, compare, change } = useReport()
  return (
    <>
      <AddFilter />
      <PeriodPicker
        period={period}
        onChange={(next) => change({ period: next === DEFAULT_PERIOD ? undefined : next })}
        compare={{ isOn: compare !== null, onChange: (isOn) => change({ compare: isOn ? undefined : false }) }}
      />
    </>
  )
}

function Unlock({ token }: { token: string }) {
  const queryClient = useQueryClient()
  const [password, setPassword] = useState('')
  const unlock = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/share/${token}/unlock`, { method: 'POST', body: JSON.stringify({ password }) })
      if (!response.ok) throw new Error(response.status === 429 ? 'Too many tries. Wait 15 minutes, then try again.' : "That isn't the password. Check it and try again.")
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['share', token] }),
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    unlock.mutate()
  }
  return (
    <Slab className="mx-auto mt-10 max-w-md p-6 sm:p-8">
      <form onSubmit={submit} className="grid gap-4">
        <h2 className="text-title font-semibold">These numbers have a password</h2>
        <div className="grid gap-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus aria-invalid={unlock.isError} />
          {unlock.isError && <p role="alert" className="text-danger-foreground">{unlock.error.message}</p>}
        </div>
        <Button type="submit" disabled={!password || unlock.isPending}>Show the numbers</Button>
      </form>
    </Slab>
  )
}
