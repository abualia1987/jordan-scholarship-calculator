#!/usr/bin/env bash
# Run in Codespaces (PostgreSQL service is "db"). NOT yet executed by the author: first run may reveal errors — report them.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL must be set (see .env.example)}"
npx prisma validate                       # validates prisma/schema.prisma
npx prisma migrate deploy                 # applies prisma/migrations/*  (use deploy, not 'migrate dev')
npx prisma generate
npx prisma db execute --file prisma/seed/seed.sql --schema prisma/schema.prisma
echo "Database ready. Next: MFA_ENCRYPTION_KEY=\$(openssl rand -base64 32) npm run admin:create"
