#!/bin/sh
# Arranque da API no contentor: migrações, primeiro administrador (se ADMIN_EMAIL) e servidor.
set -e

# Sem JWT_SECRET no ambiente, gera-se um no primeiro arranque e guarda-se no volume /dados. Assim o
# segredo nunca passa por ficheiros, mensagens nem pelo painel. Apagar o ficheiro termina todas as sessões.
if [ -z "$JWT_SECRET" ]; then
  if [ ! -s /dados/jwt_secret ]; then
    (umask 077 && node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('base64url'))" > /dados/jwt_secret)
    echo 'Segredo dos tokens criado em /dados/jwt_secret.'
  fi
  JWT_SECRET=$(cat /dados/jwt_secret)
  export JWT_SECRET
fi

node scripts/migrar.js
node scripts/primeiro-admin.js
exec node src/servidor.js
