# Fase 3 — Kubernetes base (Namespaces, Deployments, Services, ConfigMaps)

## Objetivo
Llevar el stack a Kubernetes con los recursos base, dejando ganchos limpios para
Secrets, PVC, Ingress, HPA y NetworkPolicies.

## Namespaces
| Namespace | Contenido | Por que |
|---|---|---|
| `microservices` | frontend, auth-api, todos-api, users-api, log-message-processor, zipkin | Capa de aplicacion |
| `data` | redis, postgres | Capa de datos; separar tiers habilita NetworkPolicies y cuotas por capa |

DNS cross-namespace: las apps llegan a datos por `redis.data` y `postgres.data`.

## Recurso por componente
| Componente | Recurso | Notas |
|---|---|---|
| frontend, auth-api, todos-api, users-api | Deployment + Service (ClusterIP) | stateless; RollingUpdate maxUnavailable:0 |
| log-message-processor | Deployment (sin Service) | worker pub/sub; 1 replica |
| zipkin | Deployment + Service | observabilidad |
| redis, postgres | Deployment + Service + emptyDir | Fase 3 efimero; Fase 5 -> StatefulSet + PVC |

## Configuracion
- **ConfigMaps** (no sensible): puertos, addresses, URLs, datasource URL/user, REDIS_*.
- **Secrets** (`app-secrets`, `db-secrets`): `JWT_SECRET`, `POSTGRES_PASSWORD`.
  Creados imperativamente desde `k8s/*.secret.env` (gitignored). Fase 4 los formaliza.
- Inyeccion: `envFrom: configMapRef` + `valueFrom: secretKeyRef` por variable sensible.

## Como desplegar (minikube)
```bash
minikube start --driver=docker
# cargar imagenes locales
for i in auth-api todos-api users-api frontend log-message-processor redis zipkin; do
  minikube image load msa/$i:local
done
minikube image load postgres:16-alpine
# secrets (no commiteados)
kubectl create secret generic app-secrets -n microservices --from-env-file=k8s/app.secret.env
kubectl create secret generic db-secrets  -n data          --from-env-file=k8s/db.secret.env
# manifiestos
kubectl apply -f k8s/
# acceso
kubectl port-forward -n microservices svc/frontend 18080:8080
```

## Verificacion realizada (en cluster)
- 8/8 Deployments READY (microservices + data).
- Login via frontend nginx -> auth-api -> users-api -> PostgreSQL = HTTP 200.
- CRUD /todos via frontend -> todos-api -> redis.data (cross-namespace) OK.
- log-message-processor consumio evento CREATE desde redis.data (pub/sub cross-ns).
- Config no sensible desde ConfigMap; secretos desde Secret (secretKeyRef).

## Preparado para fases siguientes
- **Secrets (F4)**: ya referenciados por secretKeyRef; falta solo formalizar/gestionar.
- **PVC (F5)**: redis/postgres con emptyDir -> cambiar a StatefulSet + volumeClaimTemplates.
- **Ingress (F6)**: frontend ClusterIP -> Ingress (addon ya habilitado en minikube).
- **HPA (F8)**: resources.requests/limits ya definidos (prerrequisito del HPA).
- **NetworkPolicies (F7)**: tiers separados por namespace + labels app/tier listos.
- **RollingUpdate**: strategy maxUnavailable:0/maxSurge:1 + probes en todos los Deployments.
