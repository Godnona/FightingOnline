# ripptopia-api

Backend for the game: auth, player profiles, social, matchmaking and the game server integration.

Client integration docs: [docs/integration-guide.md](docs/integration-guide.md)

Hướng dẫn chạy local và tự triển khai HTTPS trên VPS: [DEPLOY_VI.md](DEPLOY_VI.md).

## Running locally

Needs Node 22+ and Docker.

```bash
npm install
cp .env.example .env
npm run db:up
npm run db:migrate
npm run dev
```

The API runs on http://localhost:3333 (`GET /health/ready` checks the database too). The API docs (Swagger) are on http://localhost:3333/docs.

## Scripts

- `npm run dev` - dev server with reload
- `npm run build` / `npm start` - production build
- `npm run check` - typecheck, lint, format and tests
- `npm test` - unit and integration tests (needs `npm run db:up`)
- `npm run db:migrate` - create and apply migrations
- `npm run db:deploy` - apply migrations on staging/production
- `npm run db:studio` - Prisma Studio
- `npm run docs:openapi` - regenerate `docs/openapi.json` after changing a route (the CI fails if it is outdated)
- `npm run seed:test-players` - create the two test accounts (`-- --reset-passwords` gives them new passwords). Point `DATABASE_URL` at the target database
- `npm run smoke -- <url>` - check a deployed server end to end, signing in with `SMOKE_EMAIL` / `SMOKE_PASSWORD`
- `npm run user:set-role -- <email | display name | user id> <PLAYER | ADMIN>` - change a player's role. Use it for the first admin; after that admins can use `PATCH /admin/users/:userId/role`

Environment variables are listed in `.env.example`.
