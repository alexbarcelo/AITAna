# AITAna frontend

Next.js (App Router) + TypeScript + shadcn/ui, talking to the FastAPI backend
in `../src/aitana` through its own `/api` proxy route. See AGENTS.md
("Frontend UI conventions") for the layout and table conventions.

- **TanStack Query** for server state (`src/api/hooks.ts`), polling a submission's
  status while grading is in progress.
- **App Router** for routing: `src/app/**/page.tsx` wrap the client views in
  `src/views/`.
- **Tailwind v4 + shadcn/ui** (`src/components/ui/`) for styling, light/dark
  theme tokens in `src/app/globals.css`.
- **openapi-fetch** for a typed API client (`src/api/client.ts`, always
  same-origin `/api`), using types generated from the backend's OpenAPI schema
  (`src/api/schema.ts`).
- **`/api` proxy**: `src/app/api/[...path]/route.ts` forwards to
  `API_UPSTREAM` (read at runtime, default `http://localhost:8080`).

## Setup

```bash
npm install
npm run dev            # http://localhost:3000
# backend elsewhere? API_UPSTREAM=http://host:port npm run dev
```

`npm run build && npm start` runs the production server; `npm run lint`
(oxlint) and `npm run format` (Prettier) are what CI checks.

To add a shadcn component: `npx shadcn@latest add <name>` (config in
`components.json`).

## Regenerating API types

Whenever backend routes/schemas change, regenerate `src/api/schema.ts` from
the live OpenAPI schema (no need to run a server -- FastAPI can build the
schema from the app object directly):

```bash
cd ..
uv run python -c "import json; from aitana.api.main import app; print(json.dumps(app.openapi()))" > /tmp/openapi.json
cd frontend
npx openapi-typescript@latest /tmp/openapi.json -o src/api/schema.ts
```

(`openapi-typescript` is intentionally not a `package.json` dependency --
running it via `npx` avoids a peer-dependency conflict with this project's
TypeScript version. It's a one-shot codegen step, never imported at runtime.)
