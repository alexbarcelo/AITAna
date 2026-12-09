import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Self-contained server (`.next/standalone/server.js`) for the Docker image.
  output: 'standalone',
  // `/api/*` is proxied to the backend by `src/app/api/[...path]/route.ts`,
  // which streams bodies itself: no rewrites, so nothing is baked at build time.
}

export default nextConfig
