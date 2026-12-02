#!/usr/bin/env bash
set -e
npm install
npm install next react react-dom @prisma/client argon2 zod @fontsource/ibm-plex-sans-arabic
npm install -D prisma tailwindcss @tailwindcss/postcss postcss @types/react @types/react-dom
[ -f .env ] || cp .env.example .env
sed -i 's#^DATABASE_URL=.*#DATABASE_URL="postgresql://scholar:scholar_dev@db:5432/scholarships?schema=public"#' .env
npm test && npm run typecheck && npm run typecheck:full && npm run schema:check
echo "Setup done. Next: npm run db:setup"
