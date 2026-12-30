<div align="center">

# Shareora (P2P File Share)

**Production-ready, cross-platform peer-to-peer folder sharing directly from your browser.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](#license)
[![Node.js](https://img.shields.io/badge/Node.js-24%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)

[Features](#key-features) • [Architecture](#architecture) • [Quick Start](#quick-start) • [Configuration](#environment-configuration) • [Deployment](#deployment) • [Contributing](#contributing)

</div>

---

## Overview

**Shareora** is a real-time, cross-platform web application that lets you select a local folder and share direct access over the internet with authorized devices—for browsing, previewing, downloading, and uploading files—without uploading your entire directory to cloud storage first.

It uses **WebRTC** (`RTCPeerConnection` + `RTCDataChannel`) with a dedicated **Web Worker** for non-blocking binary streaming, and automatically falls back to an end-to-end encrypted chunked **WebSocket relay** on the Node.js signaling server when strict NATs prevent direct peer-to-peer connections.

---

## Key Features

### 1. Native File System Access & Broad Browser Fallback
- **Zero-Copy Traversal:** Uses `window.showDirectoryPicker` in modern browsers to index folders without reading entire files into memory.
- **Universal Fallback:** Supports `<input type="file" webkitdirectory>` for browsers without the File System Access API.
- **Lightweight Virtual Index:** Tracks relative paths, sizes, MIME types, and timestamps.

### 2. High-Throughput WebRTC & Relay Streaming
- **Direct P2P Data Channels:** Streams ordered binary chunks via `RTCPeerConnection` and `RTCDataChannel`.
- **Web Worker Chunking:** Offloads file slicing (64KB–256KB chunks) to `client/src/workers/chunkWorker.ts` to keep the UI responsive.
- **Integrity & Flow Control:** Verifies chunk integrity on the fly using Web Crypto API (`SHA-256`) and monitors `RTCDataChannel.bufferedAmount` to prevent buffer bloat.
- **Automatic Relay Fallback:** Transparently falls back to an encrypted chunked WebSocket relay via the Node.js server when symmetric NATs block direct P2P.

### 3. Remote Folder Explorer & Media Previews
- **Full File Manager UI:** Breadcrumb navigation, grid/list views, sorting, and live search.
- **Inline Previews:** Stream images, audio, video, PDFs, and text/code via Blob URLs without waiting for full downloads.
- **Multi-File ZIP Streaming:** Bundle and download multiple selected files on the fly using `JSZip`.
- **Bi-Directional Uploads:** Upload files back into permitted host subdirectories using `FileSystemWritableFileStream`.

### 4. Granular Access Control & Security
- **Password Protection:** PBKDF2 hashing (`SHA-256`, 100,000 iterations).
- **Session Expiration:** Configurable lifetimes (`1h`, `24h`, `7d`, or unlimited).
- **Fine-Grained Permissions:** Control `Read-Only`, `Download`, `Upload`, `Overwrite`, and `Delete` per session.
- **Instant Device Pairing:** Cryptographically secure tokens, shareable URLs, and instant SVG QR codes for mobile pairing.

### 5. White-Label Ready
- Customize app name, tagline, SEO metadata, colors, logos, and social links directly through environment variables (`VITE_*`) without modifying source code.

---

## Architecture

```mermaid
flowchart LR
    Host["Host Browser\n(File System API + Web Worker)"] <-->|"WebRTC DataChannel\n(Direct P2P Chunks)"| Peer["Peer Browser\n(Remote Explorer + JSZip)"]
    Host <-->|"WebSocket /ws\n(Signaling & Encrypted Relay Fallback)"| Server["Node.js Server\n(Express 5 + ws)"]
    Peer <-->|"WebSocket /ws\n(Signaling & Encrypted Relay Fallback)"| Server
```

### Project Structure

```text
Shareora/
├── client/                  # React 19 + Vite + Tailwind CSS v4 frontend
│   ├── src/
│   │   ├── components/      # Dashboard, Explorer, Devices, Transfers, History, Settings
│   │   ├── services/        # Signaling, WebRTC, and Transfer orchestration
│   │   ├── utils/           # Crypto, file scanner, share links, storage helpers
│   │   └── workers/         # chunkWorker.ts for non-blocking file slicing
│   └── package.json
├── server/                  # Node.js + Express 5 + WebSocket signaling & relay
│   └── src/
│       ├── server.ts        # HTTP API & /ws WebSocket server
│       └── types.ts
├── .env.example             # Environment & white-label configuration template
├── DEPLOYMENT.md            # Detailed production deployment guide
└── package.json             # Root scripts & server dependencies
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React |
| **Client Utilities** | JSZip, QRCode, Canvas Confetti, Web Crypto API, Web Workers |
| **Backend** | Node.js 24+, Express 5, `ws` (WebSockets), `cors`, `tsx` |
| **Tooling** | `pnpm` workspaces, `oxlint`, `concurrently` |

---

## Quick Start

### Prerequisites

- **Node.js** `24+` (recommended)
- **pnpm** (or `npm`)

### 1. Clone the Repository

```bash
git clone https://github.com/umbryndev/shareora.git
cd shareora
```

### 2. Install Dependencies

```bash
# Install root/server dependencies
pnpm install

# Install client dependencies
cd client && pnpm install && cd ..
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

Adjust values if needed (defaults work out of the box for local development).

### 4. Run Locally

Start both the signaling/relay server (port `4000`) and the Vite frontend (port `5173`) together:

```bash
pnpm dev
```

Or run them in separate terminals:

```bash
# Terminal 1: Backend signaling & relay server
pnpm server

# Terminal 2: Vite React frontend
pnpm client
```

Open **`http://localhost:5173`** in your browser.

---

## Available Scripts

| Command | Location | Description |
| --- | --- | --- |
| `pnpm dev` | Root | Runs both `server` and `client` concurrently |
| `pnpm server` | Root | Starts the Express + WebSocket server via `tsx` |
| `pnpm client` | Root | Starts the Vite dev server for `client/` |
| `pnpm --filter client build` | Root | Type-checks (`tsc -b`) and builds static assets to `client/dist/` |
| `pnpm --filter client lint` | Root | Runs `oxlint` on the client codebase |
| `pnpm --filter client preview` | Root | Previews the production `client/dist/` build locally |

---

## Environment Configuration

All variables are documented in [`.env.example`](.env.example).

| Variable | Scope | Description |
| --- | --- | --- |
| `PORT` | Server | Backend listening port (default `4000`; usually injected by host) |
| `SERVER_NAME` | Server | Server display name |
| `TRUST_PROXY` | Server | Set to `1` (or hop count) behind a trusted reverse proxy |
| `CORS_ORIGIN` | Server | Optional comma-separated allowed frontend origins (defaults to allowing deployed origins when unset) |
| `VITE_SERVICE_URL` | Client Build | Full WebSocket URL in production (e.g. `wss://api.example.com/ws`) |
| `VITE_API_URL` | Client Build | Backend HTTP origin in production (e.g. `https://api.example.com`; auto-derived from `VITE_SERVICE_URL` if blank) |
| `VITE_DEV_PORT` | Local Dev | Vite dev server port (default `5173`) |
| `VITE_DEV_BACKEND_PORT` | Local Dev | Local backend port for dev fallback (default `4000`) |
| `VITE_APP_NAME` / `VITE_DISPLAY_NAME` / `VITE_SHORT_NAME` | Client Build | White-label application name and short name |
| `VITE_TAGLINE` / `VITE_SEO_DESCRIPTION` | Client Build | Tagline and meta description |
| `VITE_LOGO` / `VITE_FAVICON` | Client Build | Custom logo and favicon paths (e.g. `/logo.svg`, `/favicon.svg`) |
| `VITE_COLOR_PRIMARY` / `VITE_COLOR_ACCENT` | Client Build | Optional custom theme colors |

> [!IMPORTANT]
> Variables prefixed with `VITE_` are embedded into the static frontend bundle at build time and are publicly visible in the browser. Never store secrets in `VITE_*` variables.

---

## Deployment

Because Shareora consists of a **static React frontend (`client/dist/`)** and a **long-running Node.js WebSocket server (`server/`)**, both must be deployed for sharing to work:

- **Recommended Setup:** Deploy `client/` as a static site on **Vercel** (or Netlify / Cloudflare Pages) and `server/` as a Web Service on **Render** (or Railway / Fly.io / VPS).
- **Important:** Set `VITE_SERVICE_URL` (`wss://...`) and `VITE_API_URL` (`https://...`) in your frontend host's environment variables before building.
- **Keep-Alive & State:** The current server holds active session state in memory; restarts clear active sessions, and hosts must keep their browser tab open while serving files. On Render's free tier, ping `GET /api/health` every 5–10 minutes (e.g. via UptimeRobot) to prevent idle spin-down.

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for step-by-step instructions covering **Render**, **Vercel**, **Railway**, **Fly.io**, **Cloudflare Pages**, **Netlify**, **Hostinger**, **Namecheap**, and **Linux VPS**, plus release verification and troubleshooting.

---

## Contributing

Contributions, bug reports, and feature requests are welcome!

- **Found a bug or have an idea?** [Open an issue](https://github.com/umbryndev/shareora/issues) first—especially for larger changes—so we can align on the approach before you invest time in a PR.
- **Submitting a Pull Request:**
  1. **Fork** the repository and clone your fork locally.
  2. **Install dependencies & configure env:**
     ```bash
     pnpm install
     cd client && pnpm install && cd ..
     cp .env.example .env
     ```
  3. **Create a branch** from `main`:
     ```bash
     git checkout -b feat/your-feature-name
     ```
  4. **Make your changes** and verify checks pass:
     ```bash
     # Client lint and production build
     pnpm --filter client lint
     pnpm --filter client build

     # Server type-check (if modifying server/)
     pnpm exec tsc -p server/tsconfig.json --noEmit
     ```
  5. **Keep PRs focused:** Update [`.env.example`](.env.example) and documentation if you add new environment variables or scripts, and avoid committing `.env` or build artifacts.
  6. **Commit** with a clear [Conventional Commit](https://www.conventionalcommits.org/) message (e.g. `feat: add keyboard shortcuts to explorer`, `fix: handle empty directory upload`).
  7. **Push** to your fork and open a **Pull Request** describing the change and how to test it.

---

## Security & Privacy

- Files are streamed directly from the host's browser to authorized peers; no permanent file storage happens on the server.
- Password-protected sessions use PBKDF2 (`SHA-256`, 100,000 iterations).
- If you discover a security vulnerability, please open a private security advisory on GitHub rather than a public issue.

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
