CREATE TABLE IF NOT EXISTS ward_photos (
  ward_id integer PRIMARY KEY REFERENCES wards(id) ON DELETE CASCADE,
  photo_data bytea NOT NULL,
  photo_mime_type varchar(32) NOT NULL,
  uploaded_at timestamp NOT NULL DEFAULT now()
);
