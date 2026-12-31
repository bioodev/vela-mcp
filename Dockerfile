# syntax=docker/dockerfile:1
# Imagen mínima de vela-mcp. Sin Chrome por defecto (solo HTML).
#   docker build -t vela-mcp .
#   docker build --build-arg INSTALL_CHROME=true -t vela-mcp:chrome .   # con capturas PNG/JPG

FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod

FROM node:22-slim
ARG INSTALL_CHROME=false
RUN if [ "$INSTALL_CHROME" = "true" ]; then \
      apt-get update && apt-get install -y --no-install-recommends chromium fonts-liberation \
      && rm -rf /var/lib/apt/lists/*; \
    fi
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3100 \
    VELA_DATA_DIR=/data \
    STORAGE_BACKEND=local \
    STORAGE_PATH=/data/charts \
    ENABLE_SCREENSHOTS=${INSTALL_CHROME} \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY data/defaults ./data/defaults
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3100
# Fuera de loopback el servidor exige MCP_AUTH_TOKEN (si falta, no arranca).
CMD ["node", "dist/server.js"]
