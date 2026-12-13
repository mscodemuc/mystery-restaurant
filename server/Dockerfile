# Spielserver für Mystery Restaurant. Wird aus dem Hauptordner gebaut (braucht index.html für die Spiel-Logik).
FROM node:22-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev
COPY index.html ./
COPY server/ server/
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["node", "server/index.js"]
