FROM node:22-alpine
WORKDIR /app/client-web
COPY client-web/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY client-web/server.js ./
COPY client-web/public ./public
ENV NODE_ENV=production
EXPOSE 3000
USER node
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "server.js"]
