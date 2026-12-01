# RUTEC · Lambayeque

Prototipo web progresivo de RUTEC. Mantiene la interfaz del proyecto original y añade mapa Leaflet/OpenStreetMap, lectura opcional del directorio desde Supabase y una importación SQL idempotente por CID de Google Maps.

## Ejecutar localmente

1. Instala Node.js LTS.
2. En esta carpeta ejecuta `npm install`.
3. Copia `.env.example` como `.env.local` y coloca `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (clave publicable/anon; nunca `service_role`).
4. Ejecuta `npm run dev`.
5. Para validar la compilación: `npm run build`.

Sin credenciales de Supabase, el prototipo funciona con `src/data/places.json` como respaldo local.

## Supabase

Las 11 tablas existentes se conservan. Ejecuta primero `supabase/migrations/002_extend_places.sql` y después `supabase/import/003_importar_directorio.sql` desde SQL Editor. El segundo script hace upsert por CID y deja sin publicar los registros pendientes de verificación.

La importación contiene 159 registros únicos con CID identificable en el PDF (121 verificados y 38 pendientes), agrupados en 19 distritos de la provincia de Chiclayo. Corresponden a la provincia de Chiclayo; Picsi aparece con 0 registros en el índice y las provincias de Lambayeque y Ferreñafe figuran como pendientes en el propio PDF. Por tanto, no representa una cobertura completa de los 38 distritos. Se omitieron filas genéricas de plantilla y registros sin CID identificable para evitar crear lugares ambiguos. Los valores de coordenadas, horarios e imágenes permanecen vacíos si el documento no los proporciona.

## Mapa y rutas

Leaflet muestra cartografía de OpenStreetMap. Los marcadores solo se dibujan cuando Supabase aporta latitud y longitud; el directorio extraído no incluye coordenadas estructuradas para la mayoría de registros. La generación de alternativas se limita al distrito elegido y solo utiliza lugares verificados. No calcula distancia ni duración real: para eso falta conectar un servicio de ruteo por red vial.

## Publicación en GitHub Pages

Configura `base` en `vite.config.js` con el nombre del repositorio antes de publicar bajo una ruta de proyecto, y define las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` como secrets/variables de Actions. No subas `.env.local` al repositorio.
