# Public tournament catalogue

ZonaOK renders one catalogue with schema `zonaok-torneigs-publics-v1` for every
format. `GET /v1/tournaments?catalogue=1` returns the complete packet from the
existing TRAININGS D1 binding (one canonical row), or the single public Github
Pages seed before any write. The frontend keeps the last valid service snapshot
for the session if it temporarily cannot reach the service. Original links,
IDs and the archived competition data are not altered.

Rollout: verify the GitHub Pages seed is published first, save the current
production Worker version as a rollback target, and deploy the reviewed Worker
to the existing ZonaOK training service with its existing bindings retained.
Verify anonymous catalogue reads and existing training/friendly reads first.
Set `CANONICAL_TOURNAMENTS=yes` only after the new frontend and Worker are
both tested. Use the existing publishing authorization; do not make a new
client-side credential or copy secret values. The feature flag gates writes,
not the anonymous read. Clearing that flag stops canonical writes without
deleting the catalogue or making the old snapshot current.

The editor sends a record revision; the Worker applies compare-and-swap to the
single D1 row. Archived updates currently accept name, venue and the date/time/
venue of existing fixture IDs. They never alter official match scores, the
participants, roster data or provenance. For new tournament creation, the
existing public tournament validation applies before insertion into the same
catalogue. A repeat with the same ID cannot overwrite another record.

Local checks:
`node --test cloudflare/zonaok-trainings/{canonical,tournaments,worker}.test.mjs`.
