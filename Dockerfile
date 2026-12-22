# FrameTrace-Pro web server (no Electron).
# Build: docker build -t frametrace-web .
# Run:   docker run -p 3000:3000 --env-file .env frametrace-web
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build:web

FROM oven/bun:1-slim
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/public ./public
COPY --from=build /app/data ./data
COPY --from=build /app/package.json ./package.json
EXPOSE 3000
CMD ["bun", "dist-server/server.mjs"]
