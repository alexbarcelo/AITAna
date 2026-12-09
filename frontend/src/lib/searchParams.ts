'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback } from 'react'

/**
 * The page's query string as state (filters live in the URL so a filtered
 * view can be linked and survives a reload). `update` edits a copy and
 * replaces the URL without a scroll jump or a history entry.
 */
export function useQueryParams(): [URLSearchParams, (edit: (next: URLSearchParams) => void) => void] {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const update = useCallback(
    (edit: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchParams.toString())
      edit(next)
      const query = next.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [searchParams, router, pathname],
  )
  return [searchParams, update]
}
