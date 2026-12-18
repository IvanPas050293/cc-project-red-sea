# Provenance of `position-report.sample.json`

- Source: a previously captured response from the application's AISStream snapshot endpoint; the stored object contains a raw `PositionReport` and the endpoint's `collectedAt` value.
- Live acquisition: the project record identifies this as a message received during an earlier live AISStream request. No new live request was made while completing these sprints.
- Recorded message time: `2026-11-26 18:52:09.438777476 +0000 UTC` (`MetaData.time_utc`).
- Recorded collection time: `2026-11-26T18:52:12.355Z` (`collectedAt`).
- Area: the report position is approximately 50.85714° N, 0.98920° E, within the configured Dover Strait bounding box.
- The file retains the response wrapper (`ok`, `raw`, `collectedAt`) as captured; converter tests use its `raw` field.
- AISStream storage/redistribution terms were not independently re-verified during this task. Treat the fixture as a local development/test sample and do not include it in external distribution unless those terms permit it.
