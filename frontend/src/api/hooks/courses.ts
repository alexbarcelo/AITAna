import { coursesOptions } from './options'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { client } from '../client'
import { unwrap } from './core'
import { qk } from './keys'
import type { Course } from '../types'

export function useCourses() {
  return useQuery(coursesOptions())
}

export function useCreateCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; slug?: string }) => unwrap(client.POST('/courses', { body })) as Promise<Course>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.courses }),
  })
}

export function useUpdateCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: { id: number; name: string; slug?: string }) =>
      unwrap(client.PUT('/courses/{course_id}', { params: { path: { course_id: id } }, body })) as Promise<Course>,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.courses })
      // Rubrics embed their course.
      queryClient.invalidateQueries({ queryKey: qk.rubrics })
    },
  })
}

export function useDeleteCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => unwrap(client.DELETE('/courses/{course_id}', { params: { path: { course_id: id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.courses }),
  })
}
