# React PostgreSQL connection test manager

Build a small consuming manager that can be published to Deploy Commander to exercise the local React PostgreSQL connection block against a deployed PostgreSQL owner.

## Approaches

A single test screen can switch request modes while retaining the selected connection IDs for the session. Two separate screens could isolate each request mode, with duplicated host setup and selection state. The user confirmed that both modes should be covered. Use the single screen to exercise both modes through the same block, wire, and publish target.

## Manager behavior

- Use a private React and TypeScript app in `packages/postgres-connection-test-manager`. Use the React Manager SDK `ConfigurationSection` and packaged stylesheet for the request settings and layout. Use the installer interface to create one wire for the embedded manager and dispose of it on unmount. A direct browser visit explains where to open the interface.
- Start with owner approval, using the documented legacy create request so the PostgreSQL owner collects the provisioning choices. Fixed mode supplies a database and optionally a username. Start with `connection_block_test` as the fixed database and leave the username blank for owner generation. Prevent fixed requests with a blank database.
- Import `PostgresConnectionBlock` directly from `packages/connection-react/src`. Resolve its shared connection core from the local folder in both the TypeScript and Vite configurations so a clean checkout can run without prebuilding or fetching either connection block package. Exercise discovery, selection, creation and cancellation through the owner, and removal from the test manager's selection. Display the selected ID and retain it in memory for the current session.

## Publish and format

- Use a dedicated `postgres-connection-test-manager` manifest of kind `pipeline`, with Vite output in `dist` and relative asset URLs. Add `build`, `publish:manager`, and `deploy` scripts. Use the CLI's `COMMANDER_*` environment variables or an ignored `.env` and include an `.env.example` and a short README with prerequisites and manual verification steps.
- Add Prettier write and check scripts for the manager and package workspace using the existing repository configuration. Cover supported source formats, including Svelte, and ignore generated files, packed artifacts, and credential files. Limit functional changes to the new React app.

## Verification

Run the manager checks, package formatting check, package tests, and production build. Verify the manager bundles the local source and produces publishable assets. Test the two request modes with a recording wire to check the owner request and selected ID. The manual smoke test uses a Deploy Commander instance with the compatible PostgreSQL owner and an accessible `postgres` resource. The user runs publication on their intended instance.
