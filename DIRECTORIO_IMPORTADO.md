# Directorio extraído para RUTEC

**Fuente:** `RECOPILACION DE DATOS FINAL.pdf` (PDF de 502 páginas). Se tomó como base el bloque de la entrega 7 de la provincia de Chiclayo y se consolidaron las fichas repetidas usando el CID de Google Maps cuando estaba disponible; cuando no había CID, se utilizó una clave estable compuesta por distrito, categoría, nombre y dirección.

## Resultado de extracción

- **191 registros únicos** con nombre y categoría identificables.
- **151 verificados** y **40 pendientes de verificación**, conservando el estado consignado en el PDF.
- **159 registros con CID** de Google Maps y **32 sin CID**.
- **19 distritos con registros** dentro de la provincia de Chiclayo.
- **Picsi** figura con 0 registros en el cuadro de avance del PDF.
- Las provincias de **Lambayeque** y **Ferreñafe** aparecen como pendientes en el índice de esa entrega; no se inventaron lugares para completarlas.

El cuadro resumen del PDF informa 195 registros para la provincia de Chiclayo. La extracción normalizada contiene 191 fichas distintas con nombre y categoría, después de consolidar duplicados. Por eso no se fuerza la cifra del cuadro como si fueran 195 fichas independientes.

## Qué se conserva

Nombre, categoría, distrito, provincia, dirección, descripción, precio cuando está publicado, valoración, número de reseñas, enlace de Google Maps, CID cuando existe, observaciones, estado de verificación y página de origen.

## Qué no se inventa

No se generan coordenadas, horarios, tarifas ni fotografías cuando no aparecen como datos respaldados en el documento. Los registros sin coordenadas no aparecen como marcadores en el mapa. Los registros pendientes se guardan sin publicar y no entran al generador de rutas.

## Archivos

- `src/data/places.json`: directorio local usado como respaldo de la interfaz.
- `supabase/migrations/002_extend_places.sql`: ampliación no destructiva de las tablas existentes.
- `supabase/import/003_importar_directorio.sql`: importación repetible mediante una clave estable; permite registros con y sin CID.
