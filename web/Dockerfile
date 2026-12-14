# Tokenized Stocks Atlas web: Next.js standalone server.
# Data is read at request time from DATA_DIR (/data). The image ships the committed
# snapshot there as a default; mount a volume on /data to serve fresh ETL output.

FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/data \
    CONTENT_DIR=/app/content
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public
# method.md comes from the repo's docs/ (compose passes it as the "docs" build context)
COPY --from=docs --chown=nextjs:nodejs method.md ./content/method.md
COPY --from=build --chown=nextjs:nodejs /app/assets ./assets
COPY --from=build --chown=nextjs:nodejs /app/data /data
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
