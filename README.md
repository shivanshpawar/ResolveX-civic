# ResolveX

ResolveX is a civic issue tracker I built for reporting problems on a map and following repairs. When a streetlight goes out, check the map first. If a neighbour has already reported it, you can upvote their report or add a comment. Otherwise, drop a pin and attach a photo.

[Architecture](#architecture) · [Run locally](#run-locally) · [API](BACKEND_API_CONTRACT.md) · [Sample reports](DUMMY_ISSUES.md) · [All screenshots](images/screenshots)

[![ResolveX complaint map with clustered pins, status filters and a list of 15 reports](images/screenshots/complaint-map.png)](images/screenshots/complaint-map.png)

| Community feed | Report analytics |
| --- | --- |
| [![Feed with photos, upvotes and updates on three neighbourhood reports](images/screenshots/feed.png)](images/screenshots/feed.png) | [![Report volume, resolution rate and breakdowns by category and status](images/screenshots/analytics.png)](images/screenshots/analytics.png) |

The screenshots use fictional reports and test accounts. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## How a report works

1. **Check the map.** Anyone can browse the feed, filter pins by category or status, and open the discussion. The URL keeps the filters and selected report, so you can share a specific pin.
2. **Report the issue.** Sign in as a resident, describe the problem, place a pin and check the address. Add up to five photos, then review the report before posting.
3. **Follow the response.** Open the report to see its status and discussion. Moderators can update one report or several at once. Each reporter gets a notification when the status changes. Administrators can also manage roles and suspend accounts.

ResolveX saves the report before uploading its photos. If an upload fails, **Retry photos** attaches the files to the saved report. You won’t get a duplicate pin.

**Reports are public.** Your display name, description, photos and exact pin can be visible to anyone. Leave personal contact details out of the report.

## Tech stack

<p>
  <img src="images/stack/javascript.svg" width="34" height="34" alt="JavaScript">&nbsp;&nbsp;
  <img src="images/stack/react.svg" width="34" height="34" alt="React">&nbsp;&nbsp;
  <img src="images/stack/vitejs.svg" width="34" height="34" alt="Vite">&nbsp;&nbsp;
  <img src="images/stack/tailwindcss.svg" width="34" height="34" alt="Tailwind CSS">&nbsp;&nbsp;
  <img src="images/stack/nodejs.svg" width="34" height="34" alt="Node.js">&nbsp;&nbsp;
  <img src="images/stack/express.svg" width="34" height="34" alt="Express">&nbsp;&nbsp;
  <img src="images/stack/mongodb.svg" width="34" height="34" alt="MongoDB">&nbsp;&nbsp;
  <img src="images/stack/socketio.svg" width="34" height="34" alt="Socket.IO">
</p>

| Area | Implementation |
| --- | --- |
| [Web app](client/src) | React, React Router, Zustand, Tailwind CSS and Vite |
| [API](server/src/routes) | Node.js, Express, Zod and MongoDB sessions with short-lived JWTs in HttpOnly cookies |
| [Storage](server/src/models) | MongoDB with Mongoose, GeoJSON points for nearby searches and ImageKit for photos |
| [Live updates](server/src/socket) | Socket.IO delivers pin changes, comments, votes and notifications. |
| [Public pages](client/scripts/prerender.js) | The build generates HTML, metadata, robots.txt and a sitemap for the home page, feed, map and analytics. |

## Architecture

[Express and Socket.IO](server/src/index.js) share one Node.js server. The React client uses the REST API to read and write reports. Socket.IO sends changes to the public map, individual report discussions and private notification rooms.

```mermaid
flowchart LR
    accTitle: ResolveX architecture
    accDescr: The React client calls Express and subscribes to Socket.IO events. Express reads and writes MongoDB, manages photos in ImageKit and looks up addresses through Nominatim. Leaflet requests tiles from OpenStreetMap.

    app["React + Leaflet"]
    api["Express on Node.js"]
    live["Socket.IO"]

    app <-->|Live events| live
    app <-->|/api/v1| api
    app -->|Request tiles| tiles["OpenStreetMap"]
    api -->|Saved changes| live
    api <-->|Reports, votes and sessions| db[(MongoDB)]
    live -->|Check session and role| db
    api -->|Upload and delete| photos["ImageKit"]
    api <-->|Address lookup| geo["Nominatim"]

    classDef client fill:#1e3a8a,stroke:#1e3a8a,color:#fff
    classDef service fill:#eff6ff,stroke:#2563eb,color:#172554
    classDef storage fill:#ecfdf5,stroke:#059669,color:#064e3b
    classDef external fill:#f8fafc,stroke:#64748b,color:#0f172a
    class app client
    class api,live service
    class db storage
    class tiles,photos,geo external
```

Each sign-in creates a [session](server/src/services/session.service.js). Signing out closes that session and its private socket. Changing a password signs out every device. The feed, map and analytics remain public.

Each vote has a unique report and resident pair. The feed and analytics count these records so retries can’t add extra votes.

MongoDB stores photo URLs and file IDs with each report. The browser loads the photos directly from ImageKit. The server handles [uploads and deletions](server/src/services/imagekit.service.js) and [address lookups](server/src/services/geocoder.js).

### How the map stays current

[Leaflet](client/src/components/issues/ComplaintMap.jsx) displays the map using OpenStreetMap tiles. The client loads pins in batches from [`GET /api/v1/issues/map`](server/src/controllers/map.controller.js). Each pin carries only the report ID, title, category, status and coordinates.

A report can change while the map is still loading. [`useMapPins`](client/src/hooks/useMapPins.js) buffers incoming `map:change` events and applies them after the last batch. If the server’s revision changed before the socket joined, the client fetches a fresh set of pins.

## Run locally

You’ll need Node.js 22.x (22.13 or newer), npm, a MongoDB 5.0+ database (local or Atlas), and an ImageKit account. The client and server have separate lockfiles.

### 1. Install dependencies

```sh
git clone https://github.com/shivanshpawar/ResolveX-civic.git
cd ResolveX-civic
npm --prefix server ci
npm --prefix client ci
```

### 2. Configure the environment

Copy [server/.env.example](server/.env.example) to `server/.env` and [client/.env.example](client/.env.example) to `client/.env`. Keep your existing files if you’ve already set them up.

Fill in these values in **`server/.env`**. Keep all credentials on the server.

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | A connection string with a database name, e.g. `mongodb://127.0.0.1:27017/resolvex` |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Two different random secrets. Run the command below once for each. |
| `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT` | The keys and URL endpoint from your ImageKit account |

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

For local development, keep `VITE_API_BASE_URL=/api/v1` in **`client/.env`**. Vite proxies API and Socket.IO requests to port 5000.

### 3. Start both services

Run each command in its own terminal from the repository root.

```sh
npm --prefix server run dev
```

```sh
npm --prefix client run dev
```

Open [localhost:5173](http://localhost:5173). The [readiness endpoint](http://localhost:5000/api/v1/ready) returns HTTP 200 when the API can reach MongoDB.

### 4. Try a report

Register a resident account, then open [the map](http://localhost:5173/map) in one tab and [Report issue](http://localhost:5173/issues/new) in another. Try [the market pothole](DUMMY_ISSUES.md#issue-1) with the [matching photo](images/01-market-pothole.webp). Choose **Road & Pavement**, place a test pin, check the address and submit. The pin should appear in the first tab without a refresh.

The [15 sample reports](DUMMY_ISSUES.md) are for manual testing. Use still JPEG, PNG or WebP images up to 25 megapixels and 10 MiB each. A report can have five photos with a combined upload limit of 20 MiB per request. The server re-encodes new uploads and removes embedded location metadata. Camera capture and device location need browser permission on localhost or HTTPS.

<details>
<summary>Create an administrator for moderation tests</summary>

Check which database `MONGODB_URI` selects. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and optionally `ADMIN_NAME` in `server/.env`. Use a separate email if you want to keep your resident account.

**If the email already exists, the script promotes that account and replaces its name and password.**

```sh
npm --prefix server run seed:admin
```

Remove the temporary credentials afterwards. Sign in as the administrator and open [the moderation queue](http://localhost:5173/admin). The separate `npm --prefix server run reset:password` script reads `RESET_EMAIL` and `RESET_PASSWORD`.

</details>

## Build and test

Build the client first. The tests check generated HTML, static assets and route rewrites.

```sh
npm --prefix client run build
npm --prefix client test
npm --prefix server test
npm --prefix client run lint
npm --prefix server run lint
npm --prefix client run format:check
npm --prefix server run format:check
```

The [API](server/src/release.test.js) and [security](server/src/security.test.js) integration suites skip when `TEST_MONGO_PORT` is unset. Start a separate, disposable MongoDB instance bound to `127.0.0.1` and use its port below. Each suite creates a uniquely named test database and drops it when finished. The tests use fictional accounts and mock ImageKit. Never point them at a persistent database.

```powershell
$env:TEST_MONGO_PORT = '27117'  # Replace with the disposable instance’s port
try { npm --prefix server test } finally { Remove-Item Env:TEST_MONGO_PORT }
```

## License

[MIT](LICENSE) © 2026 [Shivansh Pawar](https://github.com/ShivanshPawar). The stack icons come from [Devicon](https://github.com/devicons/devicon) v2.17.0 under its [own license](images/stack/LICENSE).
