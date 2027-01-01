import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { Button, buttonVariants } from '@/components/ui/cubby-ui/button'
import { AppHeader } from './app-header'

/** For a part of a page that has its own header. */
export function ErrorPart({ error }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div className="pt-8">
      <h1 className="text-figure font-semibold">The numbers didn't load</h1>
      <p className="text-muted-foreground mt-2 max-w-[60ch]">
        Nothing is lost. Visits are still being counted. {error instanceof Error && error.message && `What went wrong: ${error.message}`}
      </p>
      <Button className="mt-6" onClick={() => router.invalidate()}>
        Try again
      </Button>
    </div>
  )
}

export function ErrorPage(props: ErrorComponentProps) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6">
        <ErrorPart {...props} />
      </main>
    </>
  )
}

export function NotFoundPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl px-4 pt-16 sm:px-6">
        <h1 className="text-figure font-semibold">There's nothing at this address</h1>
        <p className="text-muted-foreground mt-2">The site may have been deleted, or the link has a mistake in it.</p>
        <Link to="/" className={buttonVariants({ className: 'mt-6' })}>
          See all sites
        </Link>
      </main>
    </>
  )
}
