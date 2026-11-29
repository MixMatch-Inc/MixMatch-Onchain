# syntax=docker/dockerfile:1
# MixMatch API + worker image. One image, two commands:
#   api:    node dist/src/main.js          (default)
#   worker: node dist/src/worker.js
#   one-off: node dist/scripts/migrate.js | seed-launch.js | run-job.js | make-staff.js
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @mixmatch/api...
COPY packages/contracts packages/contracts
COPY apps/api apps/api
# Compile the shared contracts to JavaScript and point the package at the compiled output for the runtime image.
RUN pnpm --filter @mixmatch/contracts run build \
 && node -e "const f='packages/contracts/package.json',p=JSON.parse(require('fs').readFileSync(f));p.main='dist/index.js';p.types='dist/index.d.ts';require('fs').writeFileSync(f,JSON.stringify(p,null,2))"
RUN pnpm --filter @mixmatch/api run build && cp -r apps/api/db apps/api/dist/db
# Drop devDependencies in place (the compiled output is already built), keeping the workspace layout.
RUN pnpm install --frozen-lockfile --prod --filter @mixmatch/api...

FROM node:22-alpine AS runtime
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=4000
RUN addgroup -S app && adduser -S app -G app
WORKDIR /repo/apps/api
COPY --from=build --chown=app:app /repo/package.json /repo/pnpm-workspace.yaml /repo/
COPY --from=build --chown=app:app /repo/node_modules /repo/node_modules
COPY --from=build --chown=app:app /repo/packages/contracts /repo/packages/contracts
COPY --from=build --chown=app:app /repo/apps/api/package.json ./package.json
COPY --from=build --chown=app:app /repo/apps/api/node_modules ./node_modules
COPY --from=build --chown=app:app /repo/apps/api/dist ./dist
USER app
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/src/main.js"]
