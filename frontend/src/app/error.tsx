'use client'

import { PageError } from '@/components/page/Page'
import { Button } from '@/components/ui/button'

/** A route that threw while rendering: say so, and offer a retry. */
export default function RouteError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="space-y-4">
      <PageError message={error.message || 'Something went wrong.'} />
      <Button variant="outline" onClick={reset}>
        Try again
      </Button>
    </div>
  )
}
