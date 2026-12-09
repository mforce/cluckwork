# Traefik dynamic config

Place local TLS certificate or middleware configuration here when deploying behind Traefik.

The scaffolded `docker-compose.yml` mounts this directory read-only at `/etc/traefik/dynamic`. Its Traefik command enables only the Docker provider, so Traefik reads no file placed here until you also enable Traefik's file provider for that directory.
