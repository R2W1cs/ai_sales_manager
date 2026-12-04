# Build stage
FROM node:24-alpine AS builder

WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@11.17.0 --activate

# Copy workspace files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/
COPY packages/config/package.json ./packages/config/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Build the application (generate Prisma client first, then bundle @app/api + @app/shared).
# Prisma config imports @app/shared/server env — skip validation and stub DATABASE_URL at build time
# (runtime env comes from Vercel; same pattern as the runner stage generate below).
RUN SKIP_ENV_VALIDATION=true \
  DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres \
  pnpm --filter @app/api db:generate && pnpm --filter @app/api build

# Production stage
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

RUN corepack enable && corepack prepare pnpm@11.17.0 --activate

# Workspace manifests needed to resolve @app/shared workspace link and catalog deps
COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml /app/.npmrc ./
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/src ./packages/shared/src
COPY --from=builder /app/packages/config/package.json ./packages/config/

# Built app, Prisma schema/migrations, and config
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts

# Install workspace deps (prisma is a filter devDependency) then generate client.
# Drop root prepare (husky) — it is a root-only devDependency and breaks container installs.
RUN node -e "const fs=require('fs'); const p=JSON.parse(fs.readFileSync('package.json','utf8')); if (p.scripts) delete p.scripts.prepare; fs.writeFileSync('package.json', JSON.stringify(p, null, 2)+'\n');" \
  && pnpm install --frozen-lockfile --filter @app/api... \
  && cd /app/apps/api \
  && SKIP_ENV_VALIDATION=true DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres pnpm exec prisma generate

WORKDIR /app/apps/api

EXPOSE 4000

# Default command for backend. Overridden for worker/migrate tasks.
# tsdown emits ESM with a .mjs extension.
CMD ["node", "dist/main.mjs"]
