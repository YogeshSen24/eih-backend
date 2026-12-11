# Decisions

- Monorepo managed with npm workspaces (pnpm also available).
- Modular monolith with separate worker app.
- PostgreSQL + Prisma for persistence.
- Redis + BullMQ for background jobs.
- TypeScript throughout backend.
- Docker Compose for local Postgres/Redis.
