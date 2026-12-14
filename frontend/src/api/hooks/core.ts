/** Every failed request throws this: the HTTP status (so a caller can react
 * to e.g. a `409` specifically) and FastAPI's `detail` as the message. */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** FastAPI's `detail`: a string, or (422) a list of `{loc, msg}` errors. */
export function detailMessage(detail: unknown, status: number): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const messages = detail
      .map((d) => {
        const item = d as { loc?: unknown[]; msg?: unknown }
        const where = Array.isArray(item.loc) ? item.loc.filter((l) => l !== 'body').join('.') : ''
        return typeof item.msg === 'string' ? (where ? `${where}: ${item.msg}` : item.msg) : null
      })
      .filter(Boolean)
    if (messages.length) return messages.join('; ')
  }
  return `Request failed (${status})`
}

export async function unwrap<T>(promise: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await promise
  if (error !== undefined || !response.ok) {
    throw new ApiError(response.status, detailMessage((error as { detail?: unknown })?.detail, response.status))
  }
  return data as T
}

/** A readable message for any error a hook can throw. */
export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (error instanceof Error && error.message) return error.message
  return fallback
}

/** Newest-first by `created_at` -- used for every course/edition dropdown so
 * the thing someone most likely just set up (this term's course, this
 * term's edition) sorts to the top. */
export function byMostRecentFirst<T extends { created_at: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.created_at.localeCompare(a.created_at))
}
