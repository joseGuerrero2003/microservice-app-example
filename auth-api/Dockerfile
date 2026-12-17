# ---------- Build stage ----------
FROM golang:1.21-alpine AS build
RUN apk add --no-cache git ca-certificates
WORKDIR /src

# Cache de dependencias: primero go.mod, luego el resto del codigo
COPY go.mod ./
RUN go mod download || true

COPY . .
RUN go mod tidy
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -o /out/auth-api .

# ---------- Runtime stage ----------
FROM alpine:3.19
RUN apk add --no-cache ca-certificates wget
WORKDIR /app
COPY --from=build /out/auth-api .
EXPOSE 8081
CMD ["./auth-api"]
