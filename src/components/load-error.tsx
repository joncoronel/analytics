import { Button } from '@/components/ui/cubby-ui/button'
import { ReportError } from '@/lib/queries'
import { cn } from '@/lib/utils'

/** Where numbers would be, when they didn't come. */
export function LoadError({ error, onRetry, className }: { error: Error; onRetry: () => void; className?: string }) {
  // The server refused this on purpose, and says why. Asking again gives the same answer.
  const isRefused = error instanceof ReportError && error.status === 400
  return (
    <div role="alert" className={cn('flex flex-col items-start gap-3 py-2', className)}>
      <p className="text-muted-foreground">{isRefused ? `${error.message}.` : "These numbers didn't load."}</p>
      {!isRefused && <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  )
}
