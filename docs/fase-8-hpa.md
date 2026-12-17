# Fase 8 — HPA (Horizontal Pod Autoscaler)

## Objetivo
Autoescalado horizontal por CPU para los servicios stateless, con `metrics-server`.

## Qué se creó/modificó
| Archivo | Cambio |
|---|---|
| `k8s/70-hpa.yaml` | 4 HPA (autoscaling/v2): frontend, auth-api, todos-api, users-api |
| addon minikube | `metrics-server` habilitado |

## Configuración (recursos usados por cada HPA)
| Servicio | min | max | métrica | Justificación |
|---|---|---|---|---|
| frontend | 2 | 5 | CPU 70% | stateless, cara al usuario |
| auth-api | 2 | 5 | CPU 70% | stateless, pico en logins |
| todos-api | 2 | 6 | CPU 70% | stateless, endpoint más usado |
| users-api | 2 | 3 | CPU 75% | **Java pesado: max conservador** en minikube de 1 nodo |

**NO** llevan HPA: redis/postgres (stateful), log-message-processor (worker pub/sub: varias
réplicas duplicarían el procesamiento), zipkin (singleton de demo).
Prerrequisito cumplido: todos los pods tienen `resources.requests` (Fase 7).

## Verificación y evidencia (real, en cluster)
1. **Enforcement de minReplicas**: al crear los HPA, los 4 Deployments pasaron de 1 a 2 réplicas.
   Evento: `SuccessfulRescale ... New size: 2; reason: Current number of replicas below Spec.MinReplicas`.
2. **metrics-server**: `kubectl get hpa` mostró utilización real (p.ej. `auth-api cpu: 17%/70%`).
3. **Scale-UP por CPU sobre umbral** (evidencia capturada):
   - `todos-api`: `New size: 3; reason: cpu resource utilization (percentage of request) above target` (CPU 184%/70%).
   - `users-api`: escaló a 4 réplicas con `cpu: 116%/75%` (antes de bajar el max a 3).

## Problema encontrado y diagnóstico (importante para la defensa)
- **Generar carga sintética en minikube de 1 nodo es frágil**:
  - `busybox wget` quema CPU en el cliente (fork/exec + DNS por request, sin keepalive) y entrega
    poca RPS → el target casi no sube. Subir a ~230 loops **saturó el nodo** y dejó a
    `metrics-server` sin readiness (HPA sin métricas).
  - Cargar `/login` (cascada a users-api+postgres) y la escalada de `users-api` a 4 JVM
    arrancando a la vez **saturaron el control plane** (API server con `TLS handshake timeout`).
- **Diagnóstico**: el cuello no era el HPA sino el host (nodo único + JVM pesadas + churn de
  reconexión Redis/Hikari que infló la CPU y disparó el autoescalado).
- **Soluciones aplicadas**: (a) matar la carga vía `minikube ssh + crictl` cuando el API no
  respondía; (b) **bajar `maxReplicas` de users-api a 3** para que no se levanten muchas JVM a la
  vez; (c) generador de carga eficiente con Node + keepalive en vez de wget.

## Criterios de éxito
- [x] metrics-server entregando métricas (`kubectl top` y HPA con %).
- [x] HPA fuerza minReplicas (1→2 en los 4).
- [x] HPA escala hacia arriba bajo CPU > umbral (todos-api 2→3, users-api 2→4) con razón registrada.
- [x] Scale-down posterior cuando la CPU baja (cooldown ~5 min por defecto).

## Cómo defenderla
"Puse HPA por CPU en los 4 stateless, con metrics-server. Demuestro dos cosas: el HPA **fuerza el
mínimo de 2 réplicas** (HA) y **escala hacia arriba** cuando la CPU supera el umbral — lo capturé
con el evento `New size: 3; reason: cpu ... above target`. Aprendí que en un minikube de 1 nodo la
carga sintética es delicada: saturé el control plane escalando JVMs pesadas, así que bajé el max de
users-api a 3 y usé un generador con keepalive. En cloud, con varios nodos, el max se sube."

## Preparación para fases siguientes
- **PodDisruptionBudget**: ahora que hay ≥2 réplicas, tiene sentido añadir PDB (minAvailable:1).
- **Helm**: los HPA se parametrizarán por entorno (min/max/umbral en values).

## Estado final y riesgos
- HPA implementado y verificado (enforcement + scale-up con evidencia).
- **Riesgo conocido**: en minikube de 1 nodo, escalar servicios Java pesados puede saturar el
  control plane. Mitigado bajando `maxReplicas`. En GKE multi-nodo no aplica.
- El cluster se reinició (minikube stop/start) para limpiar el churn acumulado del test de carga.
