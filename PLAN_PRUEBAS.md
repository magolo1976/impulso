# Plan de aceptación guiada — Impulso

**Estado:** preparado; **no ejecutado**. Empezar únicamente después de cerrar la fase de desarrollo. Para cada sección anotar resultado, captura/log y corrección necesaria. No dar una sección por validada sin la confirmación del usuario.

## Preparación
1. Actualizar `main` y ejecutar `iniciar_impulso.bat` en Windows.
2. Confirmar que abre la interfaz y que los datos persisten al reiniciar.
3. Guardar una exportación JSON antes de probar cambios destructivos.

## 1/12 — Motor de tareas
- Crear proyecto, tarea principal y tres subtareas. Confirmar jerarquía.
- Completar dos, cancelar una: comprobar progreso y cierre automático del padre.
- Reactivar una subtarea y comprobar reapertura y progreso.
- Comprobar que no se admiten ciclos, padres de otro proyecto ni ediciones incoherentes.

## 2/12 — Kanban y plantillas
- Crear plantilla, renombrar y recolorear columnas; añadir Revisión.
- Asignar plantilla a proyecto, mover tarjetas y comprobar persistencia tras recargar.
- Renombrar, reordenar y eliminar una columna opcional con tareas: verificar reasignación e historial.
- Comprobar restricciones de columnas obligatorias y comportamiento táctil.

## 3/12 — Temporizador y sesiones
- Iniciar una tarea, bloquear la pantalla, volver y comprobar tiempo.
- Cambiar a otra tarea: confirmar exclusividad y parada de la anterior.
- Detener con y sin etapa completada y añadir nota de continuación.
- Corregir una sesión finalizada; rechazar solapamientos, rangos inválidos y sesiones activas.

## 4/12 — Proyectos y entornos
- Crear/renombrar proyectos, crear/renombrar entornos y filtrar tareas.
- Comprobar que los cambios conservan asociaciones.
- Intentar borrar un entorno en uso y comprobar rechazo.

## 5/12 — Notas e ideas
- Crear nota libre y nota de tarea; editar título y contenido.
- Asociar/desasociar tarea, archivar idea y convertir otra en tarea.
- Confirmar que la idea convertida queda enlazada y no se duplica.

## 6/12 — Voz
- Conceder y denegar permisos de micrófono; comprobar mensajes.
- Iniciar dictado, hacer pausa, continuar, detener manualmente y revisar texto.
- Editar el resultado antes de guardar. Confirmar que no se almacena audio.
- Repetir en navegadores compatibles e incompatibles.

## 7/12 — Calendario
- Crear sesiones en distintos días y una que atraviese medianoche.
- Comprobar vistas día/semana/mes, navegación y minutos por día.
- Corregir horario y verificar actualización de la vista.

## 8/12 — Línea temporal
- Crear varias sesiones con pausas, revisar orden cronológico.
- Comprobar tiempo activo frente al transcurrido y relación con subtareas.
- Abrir historial desde la línea temporal.

## 9/12 — KPIs
- Comparar períodos 7/30/90 días y total.
- Contrastar minutos por proyecto/entorno con sesiones de origen.
- Comprobar sesiones en curso y correcciones.

## 10/12 — Móvil y PWA
- Revisar navegación, Kanban, formularios y temporizador en móvil.
- Instalar PWA si el navegador lo permite.
- Desconectar la red: comprobar que la interfaz abre en caché y que las operaciones que requieren API muestran el fallo sin fingir guardado.
- Reconectar y verificar integridad de datos.

## 11/12 — Seguridad y configuración
- Arrancar con contraseña y clave de sesión configuradas.
- Comprobar bloqueo de API sin autenticación, login y persistencia de sesión.
- Comprobar acceso desde localhost, protección de datos y exportación.
- Revisar HTTPS y proxy antes de cualquier exposición VPS.

## 12/12 — Cierre integral
- Arranque limpio y arranque con base SQLite existente.
- Recorrido completo: proyecto → subtarea → Play/Stop → nota/voz → calendario → KPIs → exportación.
- Inspeccionar errores del navegador, logs de contenedor y coherencia de base.
- Registrar defectos y repetir las pruebas afectadas hasta aceptación explícita.

**Criterio final:** todas las secciones verificadas en el entorno real, sin incidencias bloqueantes y con aceptación del usuario.