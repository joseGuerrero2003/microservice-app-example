FROM node:16-alpine

WORKDIR /usr/src/app

# Instala solo dependencias de produccion (sin nodemon)
COPY package*.json ./
RUN npm install --production

COPY . .

EXPOSE 8082

# Arranque directo con node (nodemon es solo para desarrollo)
CMD ["node", "server.js"]
