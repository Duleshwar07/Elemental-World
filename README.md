# Elemental World

A free-to-play, public browser game. No login, registration, subscription, or account is required. Progress stays in browser storage on the device where you play; export a save to move it to another browser or device.

## Run locally

Requirements: Node.js 20+ and npm.

```sh
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The Express API runs on port 3001. `npm test` runs the API tests, and `npm run build` creates the production frontend in `client/dist`.

## Progress and privacy

Game progress, settings, and sound preference are saved automatically in localStorage. The API serves shared, read-only game reference data; it does not receive or store player saves. Use **Settings → Export progress** to download a save, and **Import progress** in another browser to restore it. Clearing browser data removes the local save. Reset Progress permanently clears the save for this browser after confirmation.

The game currently has no accounts, login or registration APIs, payments, leaderboard, tracking, or public score submission.

## Deployment preparation

- **Frontend:** Set the Vercel project root to `client`; `client/vercel.json` supports client-side routes. Configure `VITE_API_URL` to the deployed API origin as a Vercel production environment variable.
- **Backend:** `server/Dockerfile` is suitable for AWS App Runner. Build it from the repository root (`docker build -f server/Dockerfile .`), because it needs the root lockfile. Set `PORT` and `FRONTEND_ORIGINS` in the service environment, and configure `/health` as its health check.
- **Automated deployment:** `.github/workflows/deploy.yml` runs tests and the production build on pushes to `main`, then requests an App Runner deployment and deploys the frontend to Vercel. Configure GitHub secret `AWS_ROLE_ARN` with OIDC trust for the repository; variables `AWS_REGION`, `APP_RUNNER_SERVICE_ARN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID`; secrets `VERCEL_TOKEN`; and a Vercel production `VITE_API_URL`. The App Runner service must already be connected to this repository/branch and have the correct runtime environment.
- **HTTPS, domain, and production verification:** Configure these in the hosting accounts and DNS provider. No hosting account, domain, production secrets, or live deployment has been configured or verified by this scaffold.

The game catalog (elements, recipes, missions) is served from a local data module, `server/src/gameData.js`. Player progress is deliberately not stored in a database or sent to the server.
