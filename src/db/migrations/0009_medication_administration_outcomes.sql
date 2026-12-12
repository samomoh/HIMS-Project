ALTER TABLE medication_administrations
  ADD COLUMN IF NOT EXISTS outcome varchar(20) NOT NULL DEFAULT 'Given',
  ADD COLUMN IF NOT EXISTS administered_dose varchar(100),
  ADD COLUMN IF NOT EXISTS reason text;
