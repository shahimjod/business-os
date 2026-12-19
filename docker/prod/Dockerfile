# One image, three roles (command decides): web | worker | migrate. Build: docker build -f docker/prod/Dockerfile .
# Build needs no secrets and no database.
FROM node:26-slim
ENV NEXT_TELEMETRY_DISABLED=1 CI=true
# Node 26 ships without corepack; pnpm version comes from root package.json "packageManager".
RUN npm install -g pnpm@12.29.0
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node . .
# Empty file: packages/db/src/migrate-cli.ts and next.config.ts read ../../.env: Turbopack fails the build and migrate-cli throws if it is missing.
# Real env always comes from the container; process.loadEnvFile never overrides existing variables.
RUN touch .env
# Next collects route config at build time and src/lib/auth.ts creates the DB pool at import, so env keys must exist.
# These are inline dummies for this RUN only (never stored in the image, no connection is made). Real values come at runtime.
RUN pnpm install --frozen-lockfile
RUN DATABASE_URL_APP=postgres://build:build@127.0.0.1:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-not-a-secret-0000000000 \
    BETTER_AUTH_URL=http://localhost:3000 \
    pnpm --filter @orbit/web build
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
# Default role: web. Compose overrides the command for worker and migrate.
CMD ["pnpm", "--filter", "@orbit/web", "exec", "next", "start"]
