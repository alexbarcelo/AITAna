import createClient from 'openapi-fetch'
import type { paths } from './schema'

/** Same origin everywhere: `src/app/api/[...path]/route.ts` proxies `/api/*`
 * to the backend (`API_UPSTREAM`), in development and in production alike.
 * Also the prefix for plain links (downloads, images). */
export const API_URL = '/api'

export const client = createClient<paths>({ baseUrl: API_URL })
