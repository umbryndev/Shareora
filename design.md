# Shareora — UI/UX Design Specification

Shareora is a cross-platform, browser-based peer-to-peer file and folder sharing application. Its interface is designed to let users select a local directory, establish an encrypted sharing session, and browse, preview, download, or upload files across authorized devices in real time.

---

## Design Direction

Shareora follows a clean, productivity-focused **Liquid Glass** design language—combining restrained glassmorphism, subtle translucent surfaces, balanced contrast, and a refined charcoal, soft-white, and blue/violet accent palette.

- **Clarity first:** Prioritizes visual hierarchy, generous spacing, readable sans-serif typography, and intuitive navigation over decorative flourishes.
- **Restrained effects:** Uses subtle borders, soft shadows, and controlled backdrop blur rather than heavy gradients, neon/cyberpunk aesthetics, or cluttered overlays.
- **Consistent iconography:** Uses crisp vector icons (Lucide) for navigation, file types, and device indicators, avoiding emoji in UI chrome.
- **Authentic controls:** Every control maps directly to real application functionality—no decorative or placeholder widgets.

---

## Application Layout

### Sidebar Navigation
Primary workspace views accessible from the persistent desktop sidebar (and responsive drawer/bottom navigation on smaller screens):
- **Overview** — At-a-glance summary of active shares, connected devices, and ongoing transfers
- **My Shared Folders** — Manage active and paused folder sharing sessions
- **Connected Devices** — View paired peers, connection type (Direct P2P vs. Relay), and session status
- **Active Transfers** — Live progress, throughput, and controls for in-flight uploads and downloads
- **Transfer History** — Log of completed, cancelled, and failed transfers
- **Favorites** — Quick access to bookmarked folders and frequently shared directories
- **Settings** — Appearance, network/relay preferences, security defaults, and white-label configuration

### Header Bar
- Application branding (configurable via white-label environment variables)
- Global search across shared folders and files
- Live signaling/WebRTC connection status indicator
- Notifications and session activity status

### Quick Share & Folder Cards
- **Quick Share Area:** Prominent folder picker supporting the File System Access API (`showDirectoryPicker`) with drag-and-drop and universal directory-input fallback.
- **Shared Folder Cards:** Display folder name, file count, total size, sharing status, active permission badges (`Read-Only`, `Download`, `Upload`, `Overwrite`, `Delete`), and quick actions (copy link, show QR code, manage permissions, stop sharing).

---

## Core Screens

1. **Home Dashboard:** Unified overview of active shared folders, connected devices, live transfers, and recent activity.
2. **Folder Selection & Sharing Setup:** Directory picker paired with session configuration—password protection (PBKDF2), expiration (`1h`, `24h`, `7d`, or unlimited), granular permissions, shareable URL, and instant SVG QR code.
3. **Remote Folder Explorer:** File-manager interface for connected peers featuring breadcrumb navigation, grid/list view toggle, sorting, live search, inline media/document/code previews, multi-file ZIP streaming, and bi-directional file uploads.
4. **Connected Devices:** Real-time peer list showing device metadata, transport mode (direct WebRTC vs. WebSocket relay), activity timestamps, and disconnect/revoke controls.
5. **Transfer Manager & History:** Real-time transfer queue with speed, progress bars, ETA, pause/resume/cancel/retry actions, and a filterable history log.
6. **Device Connection:** Streamlined pairing flow for joining a session via shareable URL, pairing code, or QR code scan, with password prompt when protected.
7. **Settings:** Preferences for theme/appearance, network and relay behavior, default security policies, and storage/transfer limits.

---

## Visual Design System

- **Color Palette:** Neutral charcoal dark surfaces and crisp light surfaces paired with a restrained blue/violet primary accent and semantic status colors (success, warning, error).
- **Typography:** Modern sans-serif UI typography with tabular numerals for file sizes, transfer speeds, and progress percentages.
- **Components & States:** Unified styling across cards, buttons, modals, dropdowns, context menus, and toasts—with explicit hover, focus-visible, loading, empty, error, and success states.
- **Accessibility:** Keyboard-navigable controls, high-contrast text, clear focus rings, and descriptive labels across all interactive elements.

---

## Responsive Design

- **Desktop:** Spacious multi-pane layout with a persistent sidebar, header bar, and dense data tables or grid views.
- **Tablet:** Collapsible navigation drawer with adapted card grids and balanced touch targets.
- **Mobile:** Compact navigation, touch-friendly action sheets, responsive file lists, and streamlined transfer controls for quick QR-based pairing and downloads.

---

## Metadata

- **Application Name:** Shareora (white-label configurable via `VITE_*` environment variables)
- **Application Type:** Cross-Platform Peer-to-Peer Web File & Folder Sharing
- **Design Targets:** Desktop, Tablet, and Mobile
