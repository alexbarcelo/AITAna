import { editionsOptions } from './options'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { client } from '../client'
import { unwrap } from './core'
import { qk } from './keys'
import type { Edition } from '../types'

// Global, not scoped to a course (see Edition's doc comment in ./types.ts):
// every caller wants the full list.

export function useEditions() {
  return useQuery(editionsOptions())
}

export function useCreateEdition() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; slug?: string }) =>
      unwrap(client.POST('/editions', { body })) as Promise<Edition>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.editions }),
  })
}

export function useUpdateEdition() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: { id: number; name: string; slug?: string }) =>
      unwrap(client.PUT('/editions/{edition_id}', { params: { path: { edition_id: id } }, body })) as Promise<Edition>,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.editions })
      // Rubrics, batches and submissions embed their edition.
      queryClient.invalidateQueries({ queryKey: qk.rubrics })
      queryClient.invalidateQueries({ queryKey: qk.batches })
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useDeleteEdition() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) =>
      unwrap(client.DELETE('/editions/{edition_id}', { params: { path: { edition_id: id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.editions }),
  })
}
