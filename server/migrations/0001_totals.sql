-- One row for each kind and day (UTC). Nothing about who it was.
CREATE TABLE totals (
  what TEXT NOT NULL,
  day TEXT NOT NULL,
  number INTEGER NOT NULL,
  PRIMARY KEY (what, day)
) WITHOUT ROWID;
