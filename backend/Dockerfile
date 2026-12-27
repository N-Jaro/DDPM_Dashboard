FROM node:22-alpine
WORKDIR /app

COPY backend/package.json ./
RUN npm install

COPY backend/tsconfig.json ./
COPY backend/src ./src
COPY public/data/village-risk-points.json ./data/village-risk-points.json
COPY public/data/equipment-register-demo.json ./data/equipment-register-demo.json

RUN npm run build

ENV NODE_ENV=production
ENV PORT=4001
ENV DATA_DIR=/app/data

EXPOSE 4001
CMD ["node", "dist/index.js"]
