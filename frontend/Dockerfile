# Multi-stage: `dev` is the Next.js dev server used by docker-compose
# (`target: dev`); the default (last) stage is the production image -- Next's
# standalone Node server, which also proxies /api/* to the backend
# (src/app/api/[...path]/route.ts, upstream read from API_UPSTREAM at runtime).

FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS dev
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "-H", "0.0.0.0", "-p", "3000"]

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080 \
    HOSTNAME=0.0.0.0 \
    API_UPSTREAM=http://aitana-api:8080
RUN groupadd --system --gid 10001 aitana && useradd --system --uid 10001 --gid aitana --no-create-home aitana
# standalone/ holds server.js plus only the node_modules it traces; static
# assets and public/ are not part of it and must be copied next to it.
COPY --from=build --chown=aitana:aitana /app/.next/standalone ./
COPY --from=build --chown=aitana:aitana /app/.next/static ./.next/static
COPY --from=build --chown=aitana:aitana /app/public ./public
USER 10001:10001
EXPOSE 8080
CMD ["node", "server.js"]
