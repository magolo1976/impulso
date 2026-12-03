# Impulso

PWA personal para proyectos, tareas y sesiones de trabajo. HTML, CSS y JavaScript vanilla; FastAPI + SQLite; un contenedor Docker.

## Inicio

```bash
docker compose up -d --build
```

Abre http://localhost:8765. Los datos se guardan en el volumen `impulso_data`, independiente del contenedor.

## Funciones iniciales

Crear proyectos y tareas; elegir contexto; tablero Kanban (Pendientes, Activas, Terminadas); Play/Stop con sesiones de tiempo persistidas; notas rápidas. Solo puede haber una sesión activa. En el primer Play una tarea pendiente pasa a Activas. Stop permite marcarla como terminada.

## Seguridad y alcance

Esta versión inicial **no tiene autenticación**. No expongas el puerto directamente a Internet ni lo publiques en un VPS hasta añadir autenticación y HTTPS. El reconocimiento de voz, plantillas Kanban personalizables, subtareas, sincronización offline y módulos de estadísticas/calendario están pendientes.

## Comprobación

```bash
curl http://localhost:8765/api/health
```
