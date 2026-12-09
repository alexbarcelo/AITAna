import type { NextRequest } from 'next/server'
import { Agent, fetch } from 'undici'

/**
 * Same-origin proxy to the FastAPI backend: `/api/<path>` -> `${API_UPSTREAM}/<path>`.
 *
 * A route handler rather than `next.config` rewrites on purpose: rewrites are
 * evaluated at build time (one image must work in every deployment, so the
 * upstream is read here, at request time), and they time out after 30 s,
 * while a rubric's "test this question" call or a .docx conversion can take
 * minutes. Request and response bodies are streamed both ways, so batch zip
 * uploads and file downloads never sit in memory, and there's no body-size
 * cap here (the Ingress has its own).
 */

export const dynamic = 'force-dynamic'

// Synchronous LLM calls (test-answer) can run for several minutes; undici's
// default is 300 s for headers and body alike.
const dispatcher = new Agent({ headersTimeout: 15 * 60_000, bodyTimeout: 15 * 60_000 })

// Hop-by-hop headers. `content-length` is kept on the request: the body is
// streamed through unchanged, and forwarding the length avoids a chunked
// upload (not every server reads one); `expect: 100-continue` (curl sends it
// for large uploads) is refused by undici. The response body arrives already
// decoded, so its encoding/length headers are dropped.
const DROP_REQUEST = new Set(['connection', 'keep-alive', 'transfer-encoding', 'te', 'upgrade', 'host', 'expect'])
const DROP_RESPONSE = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length'])

function upstreamBase(): string {
  return (process.env.API_UPSTREAM || 'http://localhost:8080').replace(/\/+$/, '')
}

async function proxy(req: NextRequest): Promise<Response> {
  const path = req.nextUrl.pathname.replace(/^\/api/, '') || '/'
  const target = `${upstreamBase()}${path}${req.nextUrl.search}`

  const headers: Record<string, string> = {}
  req.headers.forEach((value, key) => {
    if (!DROP_REQUEST.has(key.toLowerCase())) headers[key] = value
  })
  headers['x-forwarded-host'] = req.headers.get('host') ?? ''
  headers['x-forwarded-proto'] = req.nextUrl.protocol.replace(':', '')

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
  let upstream
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? (req.body as ReadableStream | null) : undefined,
      duplex: hasBody ? 'half' : undefined,
      redirect: 'manual',
      signal: req.signal,
      dispatcher,
    })
  } catch (err) {
    const cause = err instanceof Error && err.cause instanceof Error ? `: ${err.cause.message}` : ''
    const message = (err instanceof Error ? err.message : String(err)) + cause
    return Response.json({ detail: `The API is unreachable (${message}).` }, { status: 502 })
  }

  const responseHeaders = new Headers()
  upstream.headers.forEach((value, key) => {
    if (!DROP_RESPONSE.has(key.toLowerCase())) responseHeaders.append(key, value)
  })
  return new Response(upstream.body as ReadableStream | null, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })
}

export { proxy as DELETE, proxy as GET, proxy as HEAD, proxy as OPTIONS, proxy as PATCH, proxy as POST, proxy as PUT }
