# syntax=docker/dockerfile:1
# MixMatch web image (Next.js standalone output).
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @mixmatch/web...
COPY packages/contracts packages/contracts
COPY apps/web apps/web
# Placeholder values are only used so Next can evaluate modules while building; the running container reads its real environment.
RUN NEXT_STANDALONE=true API_URL=http://build.invalid INTERNAL_PROXY_KEY=build-time-placeholder-key-000000 pnpm --filter @mixmatch/web run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "apps/web/server.js"]
