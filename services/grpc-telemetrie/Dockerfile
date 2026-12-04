# Build depuis la racine du dépôt (voir docker-compose.yml) pour embarquer shared/ et contracts/
FROM node:22-alpine
WORKDIR /app/services/grpc-telemetrie
COPY services/grpc-telemetrie/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY shared /app/shared
COPY contracts /app/contracts
COPY services/grpc-telemetrie/src ./src
ENV NODE_ENV=production
EXPOSE 50051
USER node
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 CMD node src/healthcheck.js
CMD ["node", "src/server.js"]
