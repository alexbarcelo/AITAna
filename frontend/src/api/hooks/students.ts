import { studentsOptions } from './options'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { client } from '../client'
import { unwrap } from './core'
import { qk } from './keys'
import type { StudentImportFormat, StudentImportResult } from '../types'

export function useStudents() {
  return useQuery(studentsOptions())
}

export function useCreateStudent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { student_id: string; name: string; email?: string }) =>
      unwrap(client.POST('/students', { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.students }),
  })
}

export function useImportStudents() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, format }: { file: File; format: StudentImportFormat }) => {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('format', format)
      // See useCreateSubmission for why `body` is cast here: openapi-fetch
      // types multipart bodies from the JSON-ish schema, but the actual
      // wire format is a FormData instance, which it passes through
      // untouched.
      return unwrap(
        client.POST('/students/import', {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          body: formData as any,
        }),
      ) as Promise<StudentImportResult>
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.students }),
  })
}

export function useUpdateStudent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: number
      student_id: string
      name: string
      email: string | null
      username: string | null
    }) => unwrap(client.PUT('/students/{student_id}', { params: { path: { student_id: id } }, body })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.students })
      // Submissions embed their student.
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useDeleteStudent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (studentId: number) =>
      unwrap(client.DELETE('/students/{student_id}', { params: { path: { student_id: studentId } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.students }),
  })
}
