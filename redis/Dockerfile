# Imagen base
FROM redis:latest

# Puerto que usará Redis
EXPOSE 6379

# Persistencia AOF en /data (se monta un volumen -> PVC en Kubernetes)
CMD ["redis-server", "--appendonly", "yes"]
