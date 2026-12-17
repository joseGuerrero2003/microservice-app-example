# Fase 6 — Ingress

## Objetivo
Exponer la app por un Ingress (gateway HTTP) en lugar de `port-forward`, con
enrutamiento por path hacia varios Services.

## Que se creo
- `k8s/50-ingress.yaml`: Ingress `microservice-app` (ns microservices), `ingressClassName: nginx`,
  host `todos.local`, anotacion `ssl-redirect: "false"` (TLS llega en Cert-Manager).

## Enrutamiento (fan-out por path)
| Path | Service backend |
|---|---|
| `/login` | auth-api:8081 |
| `/todos` | todos-api:8082 |
| `/` (SPA + assets) | frontend:8080 |

## Decisiones tecnicas
- **Fan-out en el Ingress** (no solo al frontend): demuestra el Ingress como gateway real
  de microservicios y reparte por path a 3 backends. El proxy interno del nginx del frontend
  queda como respaldo (acceso directo por port-forward).
- **ingress-nginx** ya habilitado por el addon de minikube (controller NodePort 80/443).
- En minikube + driver Docker (Windows) el NodePort no es accesible directo desde el host:
  se valida con `port-forward` al `svc/ingress-nginx-controller` o `minikube tunnel`.

## Validacion (evidencia real)
```bash
kubectl get ingress -n microservices          # ADDRESS 192.168.49.2, host todos.local
kubectl port-forward -n ingress-nginx svc/ingress-nginx-controller 8000:80
curl -H "Host: todos.local" http://localhost:8000/                 # 200 (frontend)
curl -H "Host: todos.local" -X POST http://localhost:8000/login    # 200 (auth-api)
curl -H "Host: todos.local" http://localhost:8000/todos -H "Authorization: Bearer <t>"  # todos-api
# Cadena completa via Ingress: login -> crear TODO -> worker imprime opName CREATE (todoId 4)
```

## Acceso "real" (presentacion)
```bash
# Opcion A (recomendada en demo): tunnel + /etc/hosts
minikube tunnel                # expone el ingress en 127.0.0.1
# agregar a hosts: 127.0.0.1  todos.local   (o la IP de minikube)
# navegar http://todos.local
# Opcion B: port-forward al controller (lo usado para validar)
```

## Como defenderla
"Puse un Ingress como unica puerta de entrada. En vez de mandar todo al frontend, enruto por
path: /login va a auth-api, /todos a todos-api y el resto al frontend. Lo demuestro con tres
curls al mismo host todos.local que caen en tres Services distintos. El TLS lo agrega
Cert-Manager en una fase posterior; por eso el ssl-redirect esta en false."

## Estado
COMPLETADA y verificada. Pendiente (futuro): TLS via Cert-Manager (Fase 11) sobre este Ingress.
