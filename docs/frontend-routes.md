# Frontend routes (Task 03)

Router: React Router v6 `<Routes>` declared in `frontend/src/app/App.jsx`; paths and navigation items live in `frontend/src/app/routes.js`.

| Path | Page | Feature folder | Notes |
| --- | --- | --- | --- |
| `/` | Redirect to `/dashboard` | `app/` | `<Navigate replace>` |
| `/dashboard` | Energy dashboard | `features/dashboard` | Summary cards, zone table, recent readings; reading form disabled |
| `/marketplace` | Energy marketplace | `features/marketplace` | Local-only search, filter, sort on sample listings; trade preview disabled |
| `/marketplace/new` | Create energy listing | `features/marketplace` | Local draft check only; Publish disabled |
| `/ledger` | Energy ledger | `features/ledger` | Local status/zone filter on sample entries |
| `/analytics` | Analytics | `features/analytics` | Three sections: surplus leaders, unlisted surplus, zone trading |
| `*` | Page not found | `app/` | Rendered inside the shared layout |

## Preview states

Every data page reads `?state=` from the URL: `loading` shows skeletons, `empty` shows the empty state, anything else shows sample data. This is a Task 03 review aid, implemented in `components/feedback/useViewState.js`. Task 04 replaces it with real request state.

## Sample data rules

- All sample data is fictional and lives in `features/<feature>/services/sample*.js` (zones in `src/services/sampleZones.js`).
- Every page that shows sample data renders `DemoNotice`.
- No form or button implies a save: unavailable actions are `disabled` and point to visible explanatory text.
