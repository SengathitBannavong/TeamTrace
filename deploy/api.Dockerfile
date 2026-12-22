# API only, for a platform that runs one container per App.
# Build from the repo root: docker build -f deploy/api.Dockerfile -t teamtrace-api .
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/prisma.config.ts server/
COPY server/prisma server/prisma
COPY web/package.json web/
RUN npm ci -w server --include-workspace-root
COPY server server
RUN npm run build -w server

FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
# bcrypt ships prebuilt binaries; the Prisma client is already generated inside dist
RUN npm ci -w server --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY deploy/start.sh ./
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "start.sh"]
