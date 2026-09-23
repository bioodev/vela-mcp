#!/usr/bin/env sh
# Inicializa el Garage de docker-compose (idempotente): layout del nodo, bucket y
# access key con las credenciales de desarrollo que usa .env.example.
set -eu

BUCKET="${S3_BUCKET:-charts}"
KEY_ID="${GARAGE_KEY_ID:-GK0123456789abcdef01234567}"
KEY_SECRET="${GARAGE_KEY_SECRET:-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef}"

garage() { docker compose exec -T garage /garage "$@" 2>/dev/null; }

echo "Esperando a Garage..."
i=0
until garage status >/dev/null; do
  i=$((i + 1)); [ "$i" -ge 30 ] && { echo "Garage no responde. ¿Corriste 'docker compose up -d'?"; exit 1; }
  sleep 1
done

if garage layout show | grep -q "No nodes currently have a role"; then
  NODE_ID=$(garage node id -q | cut -d@ -f1)
  garage layout assign -z dc1 -c 1G "$NODE_ID" >/dev/null
  garage layout apply --version 1 >/dev/null
  echo "✔ Layout aplicado"
fi

garage bucket info "$BUCKET" >/dev/null || { garage bucket create "$BUCKET" >/dev/null; echo "✔ Bucket '$BUCKET' creado"; }
garage key info "$KEY_ID" >/dev/null || { garage key import --yes -n chart-mcp "$KEY_ID" "$KEY_SECRET" >/dev/null; echo "✔ Key importada"; }
garage bucket allow --read --write "$BUCKET" --key "$KEY_ID" >/dev/null

cat <<ENV
✔ Garage listo. Variables para .env:

STORAGE_BACKEND=s3
S3_ENDPOINT=http://localhost:3900
S3_FORCE_PATH_STYLE=true
S3_BUCKET=$BUCKET
AWS_REGION=auto
AWS_ACCESS_KEY_ID=$KEY_ID
AWS_SECRET_ACCESS_KEY=$KEY_SECRET
ENV
