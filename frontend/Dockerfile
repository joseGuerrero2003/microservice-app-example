# ---------- Build stage: compila la SPA de Vue a estaticos ----------
FROM node:9.11.1-alpine AS build
# node-sass necesita toolchain nativo para compilar en alpine
RUN apk add --no-cache python make g++ git
WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# ---------- Runtime stage: nginx sirve los estaticos ----------
FROM nginx:1.25-alpine
# Reverse proxy estatico hacia auth-api / todos-api / zipkin (mismo namespace).
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
