import { dehydrate, HydrationBoundary, QueryClient, type FetchQueryOptions } from '@tanstack/react-query'
import createClient from 'openapi-fetch'
import type { ReactNode } from 'react'
import { createElement } from 'react'
import type { paths } from './schema'

/** Server-side client: straight to the backend (`API_UPSTREAM`, same default as
 * the `/api` proxy route), since a relative `/api` doesn't exist outside the browser. */
export const serverClient = createClient<paths>({
  baseUrl: (process.env.API_UPSTREAM || 'http://localhost:8080').replace(/\/+$/, ''),
})

/**
 * Renders `children` with the given queries already in the cache, so the page
 * arrives populated instead of skeleton-first. Used from server `page.tsx`
 * files (which must be `dynamic = 'force-dynamic'`: the data is live). A
 * failed prefetch is silent -- the client hook just fetches on mount, as before.
 */
export async function Prefetched({
  queries,
  children,
}: {
  queries: FetchQueryOptions<any, any, any, any>[] // eslint-disable-line @typescript-eslint/no-explicit-any
  children: ReactNode
}) {
  const queryClient = new QueryClient()
  await Promise.all(queries.map((q) => queryClient.prefetchQuery(q)))
  return createElement(HydrationBoundary, { state: dehydrate(queryClient) }, children)
}
