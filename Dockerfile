FROM node:20-slim
RUN apt-get update && apt-get install -y stockfish && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
ENV STOCKFISH=/usr/games/stockfish
CMD ["node","server.js"]
