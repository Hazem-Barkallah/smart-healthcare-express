# Build depuis la racine du dépôt (voir docker-compose.yml) pour embarquer shared/ et contracts/
FROM node:22-alpine
WORKDIR /app/services/orchestrateur
COPY services/orchestrateur/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY shared /app/shared
COPY contracts /app/contracts
COPY services/orchestrateur/src ./src
ENV NODE_ENV=production
EXPOSE 8004
USER node
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 CMD wget -qO- http://127.0.0.1:8004/health || exit 1
CMD ["node", "src/server.js"]
