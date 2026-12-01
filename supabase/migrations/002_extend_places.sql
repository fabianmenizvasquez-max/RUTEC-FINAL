-- RUTEC: ampliar el directorio sin eliminar ni recrear las 11 tablas existentes.
-- Ejecutar una sola vez desde Supabase SQL Editor.
ALTER TABLE public.lugares
  ADD COLUMN IF NOT EXISTS clave_importacion text,
  ADD COLUMN IF NOT EXISTS google_maps_cid text,
  ADD COLUMN IF NOT EXISTS valoracion numeric(2,1),
  ADD COLUMN IF NOT EXISTS numero_resenas integer,
  ADD COLUMN IF NOT EXISTS maps_url text,
  ADD COLUMN IF NOT EXISTS observacion text,
  ADD COLUMN IF NOT EXISTS pagina_fuente integer;

CREATE UNIQUE INDEX IF NOT EXISTS lugares_clave_importacion_uidx
  ON public.lugares (clave_importacion)
  WHERE clave_importacion IS NOT NULL AND clave_importacion <> '';

CREATE UNIQUE INDEX IF NOT EXISTS lugares_google_maps_cid_uidx
  ON public.lugares (google_maps_cid)
  WHERE google_maps_cid IS NOT NULL AND google_maps_cid <> '';

CREATE TABLE IF NOT EXISTS public.imagenes_lugar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lugar_id uuid NOT NULL REFERENCES public.lugares(id) ON DELETE CASCADE,
  imagen_url text NOT NULL,
  texto_alternativo text,
  orden smallint NOT NULL DEFAULT 0,
  fuente text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.imagenes_lugar ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Imagenes publicadas visibles" ON public.imagenes_lugar;
CREATE POLICY "Imagenes publicadas visibles" ON public.imagenes_lugar
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public.lugares l
    WHERE l.id = imagenes_lugar.lugar_id
      AND l.publicado = true
      AND l.estado_verificacion = 'verificado'
  ));
GRANT SELECT ON public.imagenes_lugar TO anon, authenticated;

-- Índice útil para el filtro distrital y la lectura pública del directorio.
CREATE INDEX IF NOT EXISTS lugares_distrito_estado_idx
  ON public.lugares (distrito_id, estado_verificacion, publicado);
