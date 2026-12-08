-- Created once, when the Postgres volume is first initialised.
-- Integration tests use this database and truncate it between cases; the
-- application itself always uses `sessionpilot`.
CREATE DATABASE sessionpilot_test;
