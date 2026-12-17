# Fase 7 — Probes, Rolling Updates y Resources

## Objetivo
Consolidar y endurecer salud, despliegue sin downtime y límites de recursos en TODOS los
workloads (parte se introdujo en Fases 3 y 5; aquí se completa y verifica).

## Qué cambió
| Workload | Cambio |
|---|---|
| users-api | + `startupProbe` (tcp 8083, ~300s), readiness/liveness sin initialDelay grande, + `JAVA_TOOL_OPTIONS=-Xmx256m -Xms128m` |
| zipkin | + `strategy RollingUpdate`, + `startupProbe` (/health), + `JAVA_TOOL_OPTIONS` heap cap |
| log-message-processor | + `strategy RollingUpdate`, + `livenessProbe` exec (`pgrep -f main.py`) |
| postgres (StatefulSet) | + `updateStrategy: RollingUpdate`, + `startupProbe` (pg_isready ~120s) |
| redis (StatefulSet) | + `updateStrategy: RollingUpdate` |
| (ya existían) | resources requests/limits + RollingUpdate maxUnavailable:0/maxSurge:1 en los Deployments de app |

## Justificación técnica
- **startupProbe** separa "arrancar" de "estar vivo": la JVM lenta no es matada por el liveness
  durante el boot. Sustituye al frágil `liveness.initialDelaySeconds` grande.
- **JAVA_TOOL_OPTIONS heap cap**: Java 8 no respeta el límite de cgroup por defecto y dimensiona
  el heap según la RAM del host -> OOM/boot lento. Capar `-Xmx` hace el contenedor container-aware.
- **RollingUpdate maxUnavailable:0 / maxSurge:1**: crea el pod nuevo y solo retira el viejo cuando
  el nuevo está Ready -> sin downtime.
- **liveness del worker por proceso**: no expone HTTP; `pgrep` detecta si el proceso murió.
- **updateStrategy en StatefulSets**: actualizaciones ordenadas de redis/postgres.

## Problema encontrado y resuelto (durante la implementación)
1. **Síntoma**: al aplicar, el pod nuevo de users-api se reiniciaba 2 veces (exitCode 143) con
   evento "failed startup probe", y el rollout no convergía en 200-300s.
2. **Diagnóstico**: `kubectl describe`/`lastState` -> "Startup probe failed: connection refused"
   (Tomcat no bindeaba 8083 a tiempo). Causa raíz: con `maxSurge:1` corren 2 JVM de users-api a
   la vez en un minikube de 2 CPU -> inanición de CPU; y **Java 8 ignora el límite de cgroup** ->
   heap gigante -> GC/boot lentísimo. Incluso el API server dio TLS handshake timeout (nodo saturado).
3. **Solución**: capar el heap con `JAVA_TOOL_OPTIONS=-Xmx256m -Xms128m` (JVM container-aware) +
   ampliar `startupProbe` (failureThreshold 60, timeoutSeconds 3). Tras esto el rollout de
   users-api completó y el pod quedó **0 restarts**.

## Verificación (evidencia real)
```bash
kubectl get pods -n microservices        # users-api / zipkin: 1/1, RESTARTS 0
# Rolling update SIN downtime (auth-api) con 120 logins concurrentes vía Ingress:
kubectl rollout restart deploy/auth-api -n microservices
#   RESULTADO: 200 OK = 118 / 120  (fallos = 2)
kubectl rollout status deploy/auth-api   # successfully rolled out (pod nuevo 0 restarts)
```
- **118/120 (98.3%)** servidos durante el rolling restart. Los 2 fallos = conexiones que pegaron
  al pod justo al recibir SIGTERM (sin graceful shutdown). Mejora futura: `preStop` + apagado
  graceful para cerrar ese hueco y llegar a 0 fallos.

## Cómo defenderla
"Endurecí salud y despliegue: startupProbe para que el liveness no mate la JVM durante un boot
lento, RollingUpdate con maxUnavailable 0 para no perder tráfico, y resources en todos los pods.
Encontré un problema real: el rollout de users-api fallaba porque Java 8 ignora el límite de
memoria del contenedor y dos JVM competían por 2 CPU; lo resolví capando el heap. Lo demuestro
reiniciando auth-api mientras mando 120 logins: 118 responden 200 sin caída."

## Preparación para fases siguientes
- **HPA (Fase 8)**: los `resources.requests` (prerrequisito del HPA) están en TODOS los pods.
  Con 2+ réplicas (HPA) el rolling update de los servicios pesados será aún más suave.
- **PodDisruptionBudget**: pendiente para cuando haya réplicas >1 (se añade con HPA).

## Estado final y riesgos
- COMPLETADA y verificada. Todos los workloads con probes + resources + estrategia de update.
- Riesgo residual: en minikube de 2 CPU el rolling update de servicios Java es lento durante el
  surge (inherente al hardware local); en cloud con más CPU y réplicas es fluido.
- Mejora pendiente: graceful shutdown (preStop) para downtime estrictamente 0.
