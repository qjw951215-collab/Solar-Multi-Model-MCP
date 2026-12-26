FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 DB_PATH=/app/data/monitor.sqlite
COPY --from=build /app/dist ./dist
COPY lib ./lib
COPY drizzle ./drizzle
COPY server.mjs stdio.mjs ./
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8787
VOLUME ["/app/data"]
CMD ["node","server.mjs"]
