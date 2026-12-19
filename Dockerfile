# Demo image (README → Demo environment): the built API, the built web app and the seed script.
# compose.yaml runs it three ways: server, web (vite preview) and seed.
FROM node:24-slim

WORKDIR /app
RUN chown node:node /app
USER node

# Dependencies first so a code change does not reinstall them; postinstall generates the Prisma client.
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node server/package.json server/prisma.config.ts server/
COPY --chown=node:node server/prisma server/prisma
COPY --chown=node:node web/package.json web/
RUN npm ci

COPY --chown=node:node server server
COPY --chown=node:node web web
RUN npm run build -w server && npm run build -w web
