import { createFileRoute } from '@tanstack/react-router'

import { Badge } from '@/components/ui/cubby-ui/badge'
import { Button } from '@/components/ui/cubby-ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/cubby-ui/card'
import { DateRangePicker } from '@/components/ui/cubby-ui/date-range-picker'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold">Analytics</h1>
          <Badge>Setup</Badge>
        </div>
        <DateRangePicker aria-label="Date range" />
      </header>
      <Card>
        <CardHeader>
          <CardTitle>No sites yet</CardTitle>
          <CardDescription>
            Sites and their traffic will show up here once tracking is built.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button disabled>Add site</Button>
        </CardContent>
      </Card>
    </main>
  )
}
