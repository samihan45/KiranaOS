FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
COPY prisma prisma
RUN npm ci --no-audit && npx prisma generate
COPY . .
FROM base AS api
USER node
CMD ["sh","-c","npx prisma migrate deploy && npm run seed && exec npm run api"]
FROM base AS web
RUN npm run build
USER node
CMD ["npm","start"]
