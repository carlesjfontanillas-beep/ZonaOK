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

## Full programme editing (parallel migration, 2026-12-26)

Deploy the reviewed Worker while CANONICAL_TOURNAMENTS remains OFF. The GET
catalogue should still be the same D1 revision/IDs/fixtures/colors; verify
trainings, photos and both origins with GET/OPTIONS. Verify the old
`GET /v1/tournaments` registry index is empty just before enabling the flag.
The production registry was observed empty in read-only testing; if it gains
rows, STOP and reconcile unique IDs/ownership before allowing canonical writes.
The old registry's programmes are never deleted or overwritten by this change.

The public editor opens the existing tournament configuration screen, including
name, venue, dates, teams, group structure, rosters (3x3/4x4), schedule,
knockout references, and colours. Old public IDs are stable; started matches
and rows with shared/official records retain participants, identity and result.
Archived metadata, regulations, official result sets and qualification slots
are copied from the server's base, never trusted from the device. Public
photos remain independent and require the separate existing explicit action.
Private drafts retain their prior behaviour and are not uploaded on opening
the page. Save on a public programme is an explicit confirmed action, and a
successful UI outcome requires the current public GET revision and programme
content to agree. No code converts a private draft automatically.

`publish-programme` and `save-canonical-programme` use the single existing
D1 catalogue row and compare-and-swap. For a signed creator (not an admin), the
owner ID of the new programme is added in a separate private ownership-only
table within the CAS batch. Ownership IDs are never returned in the public JSON.
The previously admin-only special Copa 3x3 workflow remains admin controlled.
The old `upsert` endpoint rejects writes while the feature flag is ON, so
clients cannot establish a second programme in the legacy store.

Publish the updated frontend against the original authoritative repository
while the flag is OFF. Then enable CANONICAL_TOURNAMENTS only when the user has
authorized public programme editing and the above preflight is healthy.
Recheck both public URLs and the original catalogue count/revision. Do not
create a synthetic production record or modify real events to test. Prefer
admin opening an actual programme and cancelling, then user-controlled
publication of a genuine edit. If rollback is needed, turn the flag OFF;
the one-row catalogue and separate ownership table remain intact and visible.
No duplicate Worker or database is created.

Tests: node --test cloudflare/zonaok-trainings/{programme,canonical,tournaments,public-photo,worker}.test.mjs.
The new programme test executes real SQLite CAS, ownership batch, both
origins, preservation of five original records, full first Copa schedule,
4x4 creation, malformed/cyclic references, protected scores, plus actual
frontend Save handler with mocked confirmation and independent GET verification.
