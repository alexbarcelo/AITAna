import { queryOptions } from '@tanstack/react-query'
import { client as browserClient } from '../client'
import type { Course, Edition } from '../types'
import { byMostRecentFirst, unwrap } from './core'
import { qk } from './keys'

/** Query definitions shared by the hooks (browser client) and by server-side
 * prefetching in `app/**\/page.tsx` (`api/server.ts`'s client): the key and the
 * fetch/transform live in one place, so a hydrated result is exactly what the
 * hook would have fetched. */
type Client = typeof browserClient

export const studentsOptions = (client: Client = browserClient) =>
  queryOptions({ queryKey: qk.students, queryFn: () => unwrap(client.GET('/students')) })

export const coursesOptions = (client: Client = browserClient) =>
  queryOptions({
    queryKey: qk.courses,
    queryFn: async () => byMostRecentFirst(await (unwrap(client.GET('/courses')) as Promise<Course[]>)),
  })

export const editionsOptions = (client: Client = browserClient) =>
  queryOptions({
    queryKey: qk.editions,
    queryFn: async () => byMostRecentFirst(await (unwrap(client.GET('/editions')) as Promise<Edition[]>)),
  })
