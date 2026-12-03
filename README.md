# Impulso

Gestor personal de proyectos, tareas, subtareas y tiempo. PWA con **HTML/CSS/JavaScript vanilla**, FastAPI y SQLite. Sin Node, React, PostgreSQL ni GitHub Actions.

## Ejecutar en Windows

Clona o descarga este repositorio y ejecuta `iniciar_impulso.bat`. El BAT inicia Docker Desktop si es necesario, construye la imagen, espera a la API y abre el navegador.

## Ejecutar con Docker

```bash
docker compose up -d --build
```

Abre **http://localhost:8765**. Para actualizar: `git pull` y vuelve a ejecutar el BAT o `docker compose up -d --build`.

La base de datos se conserva en el volumen Docker `impulso_data`. **No uses `docker compose down -v`** salvo que quieras eliminar los datos. Realiza copias de seguridad del volumen.

## Módulos implementados (requieren validación integrada)

- Dashboard con KPIs básicos y filtros.
- Proyectos, tareas, subtareas, prioridades, contextos múltiples y estimaciones.
- Play/Stop y sesiones persistentes con exclusividad de temporizador.
- Plantillas Kanban reutilizables con columnas intermedias y asignación a proyectos.
- Avance de etapa al detener, cancelación/reactivación y nota para retomar.
- Notas independientes y asociadas a tareas.
- Historial de sesiones y calendario histórico mensual básico.
- Exportación JSON mediante `GET /api/export`.

## Pendiente antes de considerar terminada la aplicación

- Autenticación y HTTPS para publicar en VPS.
- Reconocimiento de voz con pulsación explícita de inicio/fin y motor STT.
- Sincronización de datos offline entre dispositivos.
- Calendario día/semana y analítica avanzada, progreso de tareas y mejores interacciones móviles.
- Pruebas reales de Docker, navegador y migraciones de datos existentes.

## Pruebas locales

```bash
pip install -r requirements.txt httpx
python -m unittest discover -s tests -v
```

## Seguridad

**La versión actual NO tiene autenticación.** `compose.yaml` publica el puerto solo en `127.0.0.1`; no lo expongas directamente en Internet. Para acceder desde otros equipos, añade primero autenticación y HTTPS. Los archivos de audio no se almacenan (la captura de voz todavía no está implementada).
