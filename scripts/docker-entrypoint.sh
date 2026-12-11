#!/bin/sh
set -e

echo "🔄 Aplicando esquema de base de datos PostgreSQL..."
if [ -d "./prisma/migrations" ] && [ "$(ls -A ./prisma/migrations 2>/dev/null)" ]; then
  node ./node_modules/prisma/build/index.js migrate deploy
else
  node ./node_modules/prisma/build/index.js db push --skip-generate
fi

echo "🚀 Iniciando Mi Empresa 360 (Next.js standalone)..."
exec node server.js
