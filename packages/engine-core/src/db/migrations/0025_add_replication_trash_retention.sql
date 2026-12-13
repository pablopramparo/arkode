-- Días que se guarda en la nube lo que la réplica retira (arkode/_trash/<run>).
-- NULL (todos los destinos existentes) = no se borra nunca, como hasta ahora.
ALTER TABLE replication_targets ADD COLUMN trash_retention_days INTEGER CHECK (trash_retention_days IS NULL OR trash_retention_days >= 0);
