# Deploy Shareora

This guide covers deploying the web app and its Node.js service. The recommended starting point is a static frontend on Vercel and a Node web service on Render. You can also use a hosting plan that supports a continuously running Node process and WebSockets.

## 1. Understand the two parts

| Part | What it does | Production output |
| --- | --- | --- |
| `client/` | React interface and file explorer | Static files in `client/dist/` |
| `server/` | Session signaling and relay | A running Node process |

Uploading only `client/dist/` will display the interface, but sharing also needs the running service. The Vite development proxy does not run on a static host.

## 2. Prepare the project

Use Node.js 24 and install dependencies for both folders. The commands below use npm independently in each folder. Run them from the project root.

```powershell
npm install --include=dev --no-package-lock
npm install --prefix client --include=dev --no-package-lock
```

The server currently runs TypeScript through `tsx`, which is a development dependency. Keep development dependencies installed on the server. These commands do not create lockfiles. For repeatable releases, generate and commit suitable lockfiles for both packages before switching to `npm ci`.

For a local rehearsal, copy `.env.example` to `.env`, then run the following in separate terminals from the root.

```powershell
npm run server
```

```powershell
npm --prefix client run dev
```

Open `http://localhost:5173` if the default development port is available. To build the frontend, run `npm --prefix client run build`.

## 3. Deploy the service on Render

1. Push the project to your Git repository and create a **Web Service** in Render from that repository.
2. Choose the repository root and the Node runtime. Set `NODE_VERSION` to `24.14.1` if that version is available on your plan, or select a supported Node 24 release.
3. Set **Build Command** to `npm install --include=dev --no-package-lock`.
4. Set **Start Command** to `npm run server`.
5. In **Environment**, add `TRUST_PROXY=1`, `SERVER_NAME=Shareora`, and optionally `CORS_ORIGIN=https://your-frontend.example.com` (leave `CORS_ORIGIN` unset to allow any deployed frontend origin). Let Render supply `PORT` automatically.
6. Deploy and wait for the service to start. Copy the service's public HTTPS URL from the dashboard, for example `https://your-service.example.com`.
7. *(Optional for Render free tier)* Render's free tier spins down after 15 minutes of inactivity, which clears in-memory sessions. To keep it awake, create an HTTP monitor on **UptimeRobot** or **cron-job.org** that pings `https://your-service.example.com/api/health` every 5–10 minutes.

Render supports WebSocket connections on web services. The app uses the `/ws` endpoint on that service. See [Render web services](https://render.com/docs/web-services), [WebSockets on Render](https://render.com/docs/websocket), and [Node version selection](https://render.com/docs/language-support).

## 4. Deploy the frontend on Vercel

1. Import the repository as a Vercel project.
2. Configure **Build and Output Settings** based on your **Root Directory**:
   - **If Root Directory is `./` (repo root):**
     - **Install Command:** `npm install --prefix client --include=dev --no-package-lock`
     - **Build Command:** `npm --prefix client run build`
     - **Output Directory:** `client/dist`
   - **If Root Directory is `client`:**
     - **Install Command:** `npm install --include=dev --no-package-lock`
     - **Build Command:** `npm run build`
     - **Output Directory:** `dist`
3. In **Environment Variables**, add the following values using your Render URL (with no trailing slash). Apply them to Production and any preview environments you intend to use:

   ```dotenv
   VITE_SERVICE_URL=wss://your-service.example.com/ws
   VITE_API_URL=https://your-service.example.com
   VITE_LOGO=/logo.svg
   VITE_FAVICON=/favicon.svg
   ```

4. Deploy. Open the Vercel production URL and run the checks below. If you change any `VITE_` value, trigger a **Redeploy** so the new values are baked into the bundle.

See [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) and [Vercel build settings](https://vercel.com/docs/builds/configure-a-build).

## 5. Environment variables

| Variable | Where | Meaning |
| --- | --- | --- |
| `PORT` | Backend runtime | Listening port. Prefer the platform-provided value. Local default is `4000`. |
| `TRUST_PROXY` | Backend runtime | Set to `1` (or hop count) behind a reverse proxy (Render, Railway, Fly.io, Caddy, Nginx). |
| `SERVER_NAME` | Backend runtime | Display name shown in backend startup logs (e.g. `Shareora`). |
| `CORS_ORIGIN` | Backend runtime | Optional comma-separated allowed frontend origins (e.g. `https://shareora-psi.vercel.app`). |
| `VITE_SERVICE_URL` | Frontend build | Full WebSocket URL, including `/ws`. Use `wss://` for an HTTPS deployment. |
| `VITE_API_URL` | Frontend build | Backend HTTP origin, with no `/api` suffix. Auto-derived from `VITE_SERVICE_URL` if blank. |
| `VITE_LOGO` / `VITE_FAVICON` | Frontend build | Public asset paths for branding (default `/logo.svg` and `/favicon.svg`). |
| `VITE_DEV_PORT` | Local development | Vite port, default `5173`. |
| `VITE_DEV_BACKEND_PORT` | Local development | Backend port used by the development fallback, normally `4000`. |

Use `.env.example` as a template. Hosting dashboards can supply variables directly without uploading `.env`. Values prefixed `VITE_` are included in the browser bundle and are public. Never put secrets in them.

If you serve both parts on one origin, leave the two production URL variables blank only when your hosting setup routes `/api` and `/ws` to the Node service. The repository does not provide that production routing automatically. Verify the actual sharing flow after deployment.

## 6. Hostinger or Namecheap

Check your specific plan's Node.js and WebSocket support before choosing a single-provider deployment. Static or PHP-only hosting cannot run the included Node service. A domain registration alone does not provide an application runtime.

- **Hostinger** — For a plan with Node.js web apps, use its Node deployment workflow for the backend. Install from the repository root with development dependencies and use `npm run server` as the start command where the dashboard supports commands. Publish the frontend separately as static files, or use a supported production routing setup. See [Hostinger Node.js deployment](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/).
- **Namecheap** — On a plan with **Setup Node.js App**, create a Node application and install the backend dependencies. If the panel requires a startup file, create `startup.mjs` in the repository root with the contents below and select it as the startup file if the panel supports ES modules. The wrapper loads `tsx` and starts the TypeScript service. Set runtime variables in the panel. Confirm that the plan supports WebSockets for the application URL. See [Namecheap Node.js hosting](https://www.namecheap.com/support/knowledgebase/article/10853/27/how-to-host-a-nodejs-app-on-shared-hosting-cpanel/).

  ```js
  import 'tsx';
  import './server/src/server.ts';
  ```

If either plan cannot run this long-lived service, keep the frontend on your preferred static host and use Render for the service. Set the frontend URLs to the actual service address as shown above. You can attach a custom domain through your chosen provider's dashboard.

## 7. Alternative platforms (Railway, Cloudflare Pages, Netlify, Fly.io, and VPS)

You can deploy Shareora on any platform that supports a **static frontend** and a **long-running Node.js 24+ process with WebSockets**.

### Backend on Railway

1. Create a new project in **Railway** from your GitHub repository, using `/` as the root directory.
2. Set the build command so development dependencies (`tsx`) are installed:
   ```bash
   pnpm install --prod=false
   ```
   *(Or `npm install --include=dev --no-package-lock`.)*
3. Set the start command to `pnpm server` (or `npm run server`).
4. Add `TRUST_PROXY=1` in **Variables** (Railway supplies `PORT` automatically).
5. Generate a public domain in **Settings → Networking** and note its `https://` / `wss://` URL.

### Backend on Fly.io

1. Ensure your `fly.toml` runs a single instance (`min_machines_running = 1`) with `PORT` exposed as an HTTP/WebSocket service.
2. Install dependencies including devDependencies (`tsx`), run `pnpm server`, and set `TRUST_PROXY=1`.
3. Keep the machine count to **1** so in-memory sessions stay on one instance.

### Frontend on Cloudflare Pages or Netlify

- **Cloudflare Pages:**
  1. Connect your repository and set the root directory to `client`.
  2. Set **Build command** to `pnpm install && pnpm build` and **Build output directory** to `dist`.
  3. Set environment variables `NODE_VERSION=24`, `VITE_SERVICE_URL=wss://your-backend.example.com/ws`, and `VITE_API_URL=https://your-backend.example.com`.
- **Netlify:**
  1. Set **Base directory** to `client`, **Build command** to `pnpm install && pnpm build`, and **Publish directory** to `dist`.
  2. Add the same `VITE_SERVICE_URL` and `VITE_API_URL` environment variables before building.

### Single Linux VPS (Ubuntu + PM2 + Caddy)

Serving both the static frontend and the Node.js backend behind **Caddy** on one VPS provides automatic HTTPS and `wss://` on a single origin:

1. Clone the repository and install dependencies in both root and `client/`:
   ```bash
   pnpm install
   cd client && pnpm install && cd ..
   ```
2. Build the frontend with your domain:
   ```bash
   VITE_SERVICE_URL=wss://share.example.com/ws \
   VITE_API_URL=https://share.example.com \
   pnpm --filter client build
   ```
3. Start the backend with PM2:
   ```bash
   TRUST_PROXY=1 PORT=4000 pm2 start "pnpm server" --name shareora-server
   pm2 save
   ```
4. Configure `/etc/caddy/Caddyfile` to proxy `/ws*` and `/api/*` to `localhost:4000` and serve `client/dist` for everything else:
   ```caddy
   share.example.com {
       handle /ws* {
           reverse_proxy localhost:4000
       }
       handle /api/* {
           reverse_proxy localhost:4000
       }
       handle {
           root * /path/to/shareora/client/dist
           try_files {path} /index.html
           file_server
       }
   }
   ```
   Reload Caddy (`sudo systemctl reload caddy`).

## 8. Verify a release

1. Open the public frontend URL on two devices or in two separate browser profiles.
2. On the first device, choose a small test folder and generate a sharing session.
3. On the second device, use the pairing code or link. Confirm the folder appears and open a file.
4. Download a test file. If uploads are enabled for that session, upload a disposable test file and confirm it appears on the host.
5. Check the service's deployment logs if a step fails. Repeat after a redeploy and after an idle period.

Browser folder access varies by browser and device. The host must keep the sharing tab open while serving files. Test the browsers you expect visitors to use.

## 9. Troubleshooting

| Symptom | What to check |
| --- | --- |
| The interface loads but pairing fails | Confirm the service is running and the frontend was rebuilt with the correct `VITE_SERVICE_URL` and `VITE_API_URL`. |
| Build cannot find `vite` or `tsx` | Install development dependencies in the relevant folder. Check the build and start logs. |
| A changed URL has no effect | Vite embeds variables at build time. Update the correct deployment environment and redeploy. |
| A session disappears after a restart | Sessions live in the service's memory. A restart or redeploy can remove them. Create a new session. |
| Pairing works locally only | Check that the deployed app uses public service URLs instead of `localhost` and that the host supports WebSockets. |
| First connection is slow | Some hosting plans suspend idle services. Check your provider's current plan behavior. |

## 10. Production operating notes

The current server keeps session state in memory. Start with one service instance. Multiple independent instances can hold different sessions, and restarts can interrupt active sharing. Durable sessions and coordinated multi-instance operation require additional application work. Choose a hosting plan based on your availability and traffic needs, and test a real transfer on the deployed setup before inviting users.

The frontend build is static. File contents are served from the host device during a sharing session, so keep that device and browser available. Keep deployment logs and monitor service availability using your provider's dashboard.
