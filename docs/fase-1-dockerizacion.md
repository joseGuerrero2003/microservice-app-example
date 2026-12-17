# Fase 1 — Dockerizacion y entorno local reproducible

## Objetivo
Levantar los 7 componentes con un solo comando (`docker compose up`), de forma
reproducible, con imagenes pequenas y orden de arranque correcto. Base para las
fases de Kubernetes.

## Como levantar
```bash
cp .env.example .env      # ajustar valores locales
docker compose build
docker compose up -d
docker compose ps
```
Frontend: http://localhost:8080 · Auth API: http://localhost:8081 · Todos API: http://localhost:8082 · Zipkin: http://localhost:9411

Usuarios de prueba: `admin/admin`, `johnd/foo`, `janed/ddd`.

## Componentes y puertos
| Servicio | Imagen base | Puerto | Notas |
|---|---|---|---|
| frontend | nginx:1.25-alpine (multi-stage build con node:9.11) | 8080 | SPA estatica + reverse proxy |
| auth-api | golang:1.21 -> alpine:3.19 | 8081 | binario Go, 19.9 MB |
| todos-api | node:16-alpine | 8082 | Express, arranque `node server.js` |
| users-api | maven:3.6.3 -> eclipse-temurin:8-jre-alpine | 8083 | Spring Boot, JRE 8 |
| log-message-processor | python:3.6-alpine | - | worker Redis pub/sub |
| redis | redis:latest | 6379 | cola pub/sub (sin auth en local) |
| zipkin | openzipkin/zipkin | 9411 | tracing |

## Decisiones clave (defensa)
1. **Multi-stage builds**: auth-api compila en `golang` y corre en `alpine` (19.9 MB);
   frontend compila la SPA con node y la sirve con nginx (50.5 MB en vez de ~1 GB).
2. **go.mod versionado** en auth-api: build reproducible (echo v3.3.10, zipkin-go v0.2.5,
   jwt-go v3.2.0) en vez de `go mod init` en tiempo de build.
3. **Imagen base obsoleta corregida**: `openjdk:8-jdk-alpine` ya no existe en Docker Hub;
   reemplazada por `eclipse-temurin:8-jre-alpine` (Adoptium).
4. **TLS de Redis configurable por entorno** (`REDIS_TLS`): el codigo forzaba TLS/SSL
   incondicional contra un Redis plano -> el stack no arrancaba. Ahora se activa solo en prod.
5. **Healthchecks + depends_on**: redis y zipkin arrancan y se vuelven `healthy` antes que
   los servicios que dependen de ellos.
6. **nginx con resolver dinamico** (127.0.0.11): resuelve los backends en tiempo de request,
   no falla al arrancar si un backend aun no esta listo.
7. **Secretos fuera del codigo**: `JWT_SECRET` y `REDIS_PASSWORD` via `.env` (gitignored) +
   `.env.example` versionado. Preparado para migrar a Secrets en K8s.

## Bugs encontrados y corregidos al ejecutar
- todos-api crasheaba enviando `AUTH ''` a un Redis sin password -> password condicional.
- log-message-processor no parseaba mensajes (`.decode()` sobre str con `decode_responses=True`)
  -> parser tolerante a str/bytes y filtrado de confirmaciones de subscribe.

## Verificacion realizada
- `GET /version` (auth-api) -> 200.
- `POST /login admin/admin` -> JWT con rol ADMIN (auth-api -> users-api).
- `POST /login` credenciales malas -> 401.
- `GET/POST /todos` con JWT -> CRUD OK.
- Crear TODO -> log-message-processor imprime evento `CREATE` (Redis pub/sub OK).
- Frontend `http://localhost:8080` -> 200; proxy `/login` via nginx -> 200; `vendor.js` sintaxis valida.

## Pendiente / mejora futura
- Commitear `go.sum` para reproducibilidad total (hoy se genera en build).
- El warning de UglifyJS (ES6 en `zipkin-instrumentation-vue-resource`) no rompe el bundle,
  pero conviene migrar el build del frontend en una fase posterior.
