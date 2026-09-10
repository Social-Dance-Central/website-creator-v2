FROM node:24.21.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Vite values are public configuration, never service-role credentials.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_SENTRY_DSN
# Canonical editor origin (e.g. https://websitecreator.socialdancecentral.com).
# Pins the magic-link auth flow to ONE host so the per-origin Supabase session is
# never split across the legacy/canonical hostnames. Unset for same-origin dev.
ARG VITE_EDITOR_CANONICAL_ORIGIN
RUN npm run build && npm prune --omit=dev

FROM node:24.21.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/server-dist ./server-dist
COPY --from=build --chown=node:node /app/dist ./dist
# The export worker collects source files and scaffold assets at runtime.
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/server/shared ./server/shared
COPY --from=build --chown=node:node /app/server/worker/export-package ./server/worker/export-package
USER node
EXPOSE 8080
CMD ["npm", "run", "start:web"]
