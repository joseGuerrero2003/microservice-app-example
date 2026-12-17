# Fase 4 — Secrets

## Objetivo
Separar config sensible de no-sensible, gestionar JWT_SECRET / POSTGRES_PASSWORD /
REDIS_PASSWORD como Secrets, y dejar la ruta a External Secrets / GCP Secret Manager.

## Separacion ConfigMap vs Secret
| Va en ConfigMap (no sensible) | Va en Secret (sensible) |
|---|---|
| puertos, *_API_ADDRESS, URLs zipkin | JWT_SECRET |
| SPRING_DATASOURCE_URL / USERNAME | POSTGRES_PASSWORD |
| REDIS_HOST/PORT/CHANNEL/TLS | REDIS_PASSWORD |
| POSTGRES_DB / POSTGRES_USER | |

## Secrets
- `microservices/app-secrets`: JWT_SECRET, POSTGRES_PASSWORD, REDIS_PASSWORD
  (consumidos por auth-api, todos-api, users-api, log-message-processor)
- `data/db-secrets`: POSTGRES_PASSWORD, REDIS_PASSWORD (postgres, redis)

## Buenas practicas aplicadas
- Valores NUNCA en git ni en la linea de comandos: se crean con
  `--from-env-file=k8s/*.secret.env` (gitignored). Nada de `--from-literal`.
- Inyeccion por `valueFrom.secretKeyRef` (explicito, minima exposicion), no envFrom.
- Secrets separados por tier/namespace (app vs data) -> blast radius reducido.
- Redis con autenticacion real (`--requirepass $(REDIS_PASSWORD)` desde Secret).
- Plantillas committeadas SIN valores (`k8s/secrets/*.example.yaml`).

## Ruta de migracion (prod)
`k8s/secrets/external-secrets.example.yaml`: SecretStore + ExternalSecret que
materializan el Secret de K8s desde GCP Secret Manager via External Secrets
Operator + Workload Identity. Ningun valor vive en el cluster ni en git.

## Validacion (evidencia)
```bash
# Redis exige auth ahora:
kubectl exec -n data redis-0 -- redis-cli ping            # -> NOAUTH
kubectl exec -n data redis-0 -- redis-cli -a *** ping     # -> PONG
# App funciona con redis autenticado (todos-api/log-proc usan el Secret):
#   login 200, POST /todos OK, worker imprime opName: CREATE
kubectl get secret app-secrets -n microservices           # solo nombres, no valores
```

## Como defenderla
"Separe config de secretos: lo no sensible en ConfigMaps, lo sensible en Secrets
inyectados por secretKeyRef. Ningun secreto esta en git ni se tipeo en consola; se
crean desde archivos gitignored. Redis ahora exige password — lo demuestro con un
ping que da NOAUTH y otro autenticado que da PONG. Y dejo la ExternalSecret lista
para que en GCP los valores salgan de Secret Manager, no del cluster."
