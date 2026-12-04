FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production SERVICE_NAME=ai-assistant-service
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
USER node
EXPOSE 4008
CMD ["node", "src/server.js"]
