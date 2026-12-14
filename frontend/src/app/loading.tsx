import { Skeleton } from '@/components/ui/skeleton'

/** Shown by Next while a route's server part renders (shared by every route). */
export default function Loading() {
  return (
    <div className="space-y-6" aria-busy>
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  )
}
