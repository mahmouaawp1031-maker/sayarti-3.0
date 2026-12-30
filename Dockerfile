# Sayarti 3.0 — Production Container (works on Railway Free, Back4app Free, Render Free)
FROM node:22-bookworm-slim AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install --include=dev --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV GEMINI_MODEL=gemini-3.5-flash-lite

COPY package*.json ./
COPY server/package*.json ./server/
RUN npm --prefix server install --omit=dev --no-audit --no-fund

COPY server/ ./server/
COPY --from=client-builder /app/client/dist ./client/dist

RUN mkdir -p /app/data

EXPOSE 4000
CMD ["node", "server/src/index.js"]
