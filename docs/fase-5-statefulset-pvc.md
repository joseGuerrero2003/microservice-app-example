# Fase 5 — StatefulSets + PVC

## Objetivo
Persistencia real en la capa de datos: redis y postgres pasan de
Deployment+emptyDir (efimero) a StatefulSet + PVC (sobrevive a la recreacion del pod).

## Que cambio
| Antes (F3) | Ahora (F5) |
|---|---|
| Deployment redis/postgres | StatefulSet redis/postgres |
| emptyDir | volumeClaimTemplates -> PVC (RWO) |
| Service ClusterIP | Service headless (clusterIP: None) |

- redis: PVC `redis-data` 1Gi en /data (AOF). Identidad estable `redis-0`.
- postgres: PVC `postgres-data` 2Gi en /var/lib/postgresql/data (PGDATA en subdir).
- StorageClass: `standard` (provisioner dinamico de minikube). En GKE -> `pd-balanced`.

## Por que StatefulSet (no Deployment)
- Identidad de red estable (`redis-0`, `postgres-0.postgres.data`) -> necesaria para datos.
- Vinculo 1:1 pod<->PVC via volumeClaimTemplates (cada replica su volumen).
- Orden y unicidad de arranque (relevante si se escala a replicas/cluster).

## Validacion (evidencia)
```bash
kubectl get statefulset -n data        # redis 1/1, postgres 1/1
kubectl get pvc -n data                # ambos PVC Bound (1Gi, 2Gi)
# Prueba de persistencia (la clave):
#  1) crear TODO 'persiste-en-pvc'
kubectl delete pod redis-0 postgres-0 -n data
#  2) tras recrearse: GET /todos conserva 'persiste-en-pvc'
#     y SELECT count(*) FROM users = 3
```
Resultado real: el TODO y los 3 usuarios sobrevivieron al borrado de los pods.

## Como defenderla
"Cambie redis y postgres a StatefulSet con volumeClaimTemplates, que les da un PVC
propio con identidad estable. La diferencia con emptyDir la demuestro en vivo: creo
un TODO, BORRO el pod de redis, Kubernetes lo recrea reattachando el mismo PVC, y el
TODO sigue ahi. Con emptyDir se habria perdido. Igual con los usuarios en Postgres."

## Preparacion cloud
volumeClaimTemplates + StorageClass se mapean directo a discos persistentes de GKE;
solo se cambia el storageClassName en values de Helm por entorno.
