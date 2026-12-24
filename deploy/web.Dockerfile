# Web app only: static files behind nginx, which passes /api to API_ORIGIN (same domain for the browser).
# Build from the repo root: docker build -f deploy/web.Dockerfile -t teamtrace-web .
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci -w web --include-workspace-root --ignore-scripts
COPY web web
RUN npm run build -w web

FROM nginx:1-alpine
ENV API_ORIGIN="" NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 NGINX_ENVSUBST_FILTER="^(API_ORIGIN|NGINX_LOCAL_RESOLVERS)$"
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/web/dist /usr/share/nginx/html
