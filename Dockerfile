# syntax=docker/dockerfile:1
FROM node:24.14.0-bookworm-slim@sha256:d8e448a56fc63242f70026718378bd4b00f8c82e78d20eefb199224a4d8e33d8 AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
RUN npm ci
COPY tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY database ./database
RUN npm run build

FROM base AS production-deps
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
RUN npm ci --omit=dev --workspace=@uniplan/api --workspace=@uniplan/contracts --ignore-scripts && npm cache clean --force

FROM base AS api
ENV NODE_ENV=production UNIPLAN_HOST=0.0.0.0 UNIPLAN_PORT=3000
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/drizzle ./apps/api/drizzle
COPY --from=build /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /app/database/uniplan-demo.sqlite ./database/uniplan-demo.sqlite
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/server.js"]

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS web
COPY --from=build /app/apps/web/dist /srv
COPY deploy/Caddyfile deploy/Caddyfile.https deploy/site.caddy deploy/api.caddy /etc/caddy/
EXPOSE 80 443

FROM api AS render-api
ENV UNIPLAN_PORT=10000
EXPOSE 10000
CMD ["sh", "-c", "node apps/api/dist/commands/migrate.js && exec node apps/api/dist/server.js"]
