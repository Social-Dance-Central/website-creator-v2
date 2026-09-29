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
# Opt-in Yjs (CRDT) editor store. Default empty so a normal prod build is
# unchanged (flag OFF → Immer store). The local Docker stack passes "true".
ARG VITE_YJS_EDITOR
ARG VITE_COLLAB_URL
# Railway injects the deploy commit SHA. vite.config.ts reads it at build time
# for the client Sentry release id (the build stage has no git binary and
# .dockerignore excludes .git/, so a `git rev-parse` there would fail). Promoted
# to ENV below so the `npm run build` RUN sees it.
ARG RAILWAY_GIT_COMMIT_SHA
# Vite only reads `import.meta.env.VITE_*` from process.env at build time, so the
# ARGs above must be present in the RUN's environment. Promote them to ENV so the
# `npm run build` below bakes the intended values into the client bundle instead
# of falling back to a copied .env (which .dockerignore keeps out of the context).
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
    VITE_SENTRY_DSN=$VITE_SENTRY_DSN \
    VITE_EDITOR_CANONICAL_ORIGIN=$VITE_EDITOR_CANONICAL_ORIGIN \
    VITE_YJS_EDITOR=$VITE_YJS_EDITOR \
    VITE_COLLAB_URL=$VITE_COLLAB_URL \
    RAILWAY_GIT_COMMIT_SHA=$RAILWAY_GIT_COMMIT_SHA
RUN npm run build && npm prune --omit=dev

FROM node:24.21.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
# The export worker publishes sites with a git smart-HTTP packfile push
# (server/worker/services/github-push.ts). The slim base has no git binary, and
# git's HTTPS transport verifies GitHub's cert against the system CA store — so
# ca-certificates is required too (it is only a Recommends of git, which
# --no-install-recommends would otherwise skip, leaving "CAfile: none").
#
# libjemalloc2: the image-variant worker runs thousands of distinct sharp/libvips
# encodes; glibc's allocator fragments and never returns the freed native buffers
# to the OS (worker RSS floored at ~1GB idle even with MALLOC_ARENA_MAX=2).
# jemalloc (LD_PRELOAD'd only on start:worker, see package.json) purges dirty
# pages on a background thread and hands memory back. The package is inert for
# web/collab, which do not preload it.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates libjemalloc2 \
  && rm -rf /var/lib/apt/lists/*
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
EXPOSE 8080 1234
CMD ["npm", "run", "start:web"]
