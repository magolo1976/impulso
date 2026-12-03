# Impulso — Tus ideas, en movimiento

Gestor personal de proyectos, tareas, subtareas, notas y tiempo. PWA con JavaScript vanilla, FastAPI, SQLite y Docker. Sin GitHub Actions.

## Arranque

En Windows ejecuta `iniciar_impulso.bat`. En otros sistemas usa `docker compose up -d --build` y abre http://localhost:8765.

La base de datos se guarda en el volumen Docker `impulso_data`. **No ejecutes `docker compose down -v`** si deseas conservar los datos.

## Desarrollo de las 12 secciones

1. Motor de tareas y subtareas.
2. Kanban y plantillas dinámicas.
3. Temporizador, sesiones e historial de correcciones.
4. Proyectos y entornos configurables.
5. Notas y bandeja de ideas.
6. Dictado por voz con control manual (según compatibilidad del navegador).
7. Calendario histórico día, semana y mes.
8. Línea temporal de sesiones.
9. KPIs por período, proyecto y entorno.
10. Diseño móvil y PWA con caché de interfaz.
11. Contraseña opcional, sesión autenticada y configuración de despliegue.
12. Preparación de la validación integrada y documentación.

**Estado:** código de desarrollo subido; las pruebas funcionales e integradas quedan expresamente pendientes de la fase de aceptación guiada. No debe interpretarse como aplicación verificada.

## Acceso y despliegue

Para proteger la API define `IMPULSO_PASSWORD` y `IMPULSO_SESSION_SECRET` (cadena aleatoria larga) en un archivo `.env` local antes de iniciar Docker. Nunca subas ese archivo al repositorio.

```dotenv
IMPULSO_PASSWORD=elige-una-contrasena-larga
IMPULSO_SESSION_SECRET=elige-una-clave-aleatoria-larga
```

Por defecto, sin contraseña, solo debe usarse en localhost. Docker publica el puerto únicamente en `127.0.0.1:8765`. Para VPS utiliza un proxy HTTPS, acceso restringido y copias de seguridad; **no publiques el puerto sin protección**. La sesión dura siete días. El dictado depende del navegador y puede usar un servicio de reconocimiento externo; no se guardan grabaciones de audio en la aplicación.

## Límites conocidos antes de aceptación

- El caché PWA permite abrir la interfaz sin red, pero **no** sincroniza datos offline ni permite operar contra la API desconectada.
- La compatibilidad de instalación PWA y reconocimiento de voz varía por navegador.
- La autenticación es de una única contraseña compartida, sin usuarios ni recuperación de credenciales.
- La exportación JSON está disponible en Ajustes; la restauración automatizada aún no está implementada.
- Se deben verificar migraciones SQLite, integridad de estados, accesibilidad y experiencia móvil en la fase de pruebas.

## Pruebas posteriores

Consulta `PLAN_PRUEBAS.md`. **No se han ejecutado pruebas en esta fase de desarrollo.**
