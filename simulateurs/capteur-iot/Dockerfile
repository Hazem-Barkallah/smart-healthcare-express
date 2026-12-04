FROM node:22-alpine
WORKDIR /app/simulateurs/capteur-iot
COPY simulateurs/capteur-iot/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY contracts /app/contracts
COPY simulateurs/capteur-iot/src ./src
ENV NODE_ENV=production
USER node
CMD ["node", "src/capteur.js"]
