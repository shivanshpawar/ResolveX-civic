# ResolveX — Civic Issue Reporting & Tracking

ResolveX is a map-first civic issue reporting and tracking platform built with the MERN stack. Residents can document local problems with descriptions, categories, precise map locations, and photos. Moderators and administrators can review reports and update their status, while reporters receive notifications and real-time updates.

## Features

### Issue Reporting and Discovery

- Three-step issue submission form for details, location/photos, and final review
- Issue title, description, category, address, latitude, and longitude
- Interactive map pinning with React-Leaflet and OpenStreetMap
- Device geolocation and Nominatim reverse geocoding
- Search and filter issues by category and status
- Sort reports by newest, oldest, or most upvoted
- Pagination and nearby issue discovery
- Nested comments with a maximum documented depth of three
- Upvotes and live upvote counters

### Camera and Image Support

- Drag-and-drop or file-browser photo selection
- Direct camera capture in supported browsers
- Front/rear camera switching
- JPEG capture at 92% canvas quality
- Image preview, lightbox enlargement, and removal before submission
- Supports JPEG, JPG, PNG, and WebP
- Maximum of five images per issue
- Maximum of 10 MB per image
- Camera permission and secure-context support required outside localhost
- Captured photos and selected files are uploaded through `FormData`

### ImageKit Integration

- Server uploads issue images to ImageKit
- Images are stored under `/resolvex/issues/{issueId}`
- Each image receives a unique timestamped filename
- Uploaded metadata is saved with the issue:
  - Image URL
  - ImageKit file ID
  - Thumbnail URL
  - Filename
  - File size
- Automatic `320 × 220` thumbnails using ImageKit transformations
- Image deletion through the API and removal from ImageKit
- Issue ownership or moderator/admin authorization is required for image operations

### Real-Time Updates

- Socket.io broadcasts issue creation events
- Issue-specific rooms receive status and update events
- Reporter notifications for status changes and deletions
- Moderator/admin notifications for new issues and reporter edits
- Role-change notifications
- Real-time account and issue activity support

### Moderation and Administration

- Role-based access for `user`, `moderator`, and `admin`
- Moderators can review issues and update statuses
- Individual and bulk issue moderation
- Rejection reasons
- Automatic reviewer and review timestamps
- Resolution timestamps
- Administrator user listing
- Role management
- User suspension and restoration
- Admin statistics and pending-review counts

### Authentication

- Registration and login
- JWT access and refresh tokens
- HttpOnly authentication cookies
- Automatic access-token refresh through Axios
- Logout and current-user identity endpoints
- Password hashing with bcryptjs
- Suspended-account enforcement
- Protected frontend routes and server authorization

### Analytics

- Total issue count
- Open and resolved issue totals
- Issue creation trends
- Category distribution
- Status distribution
- Top issues by engagement
- Average resolution time by category
- MongoDB aggregation pipelines for analytics

## Principal Workflow

1. A user registers or logs in.
2. The resident opens **Report a Civic Issue**.
3. The resident enters a title, category, and detailed description.
4. The user:
   - Pins the issue on the map
   - Uses browser geolocation
   - Enters an address
5. Coordinates are converted into a readable location using Nominatim when available.
6. The resident optionally captures or selects images.
7. The issue is submitted and stored in MongoDB.
8. Moderators and administrators are notified.
9. Moderators review and update the issue status.
10. The reporter receives an in-app notification.
11. Socket.io broadcasts the updated issue to connected clients.

## Technology Stack

| Area | Technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS |
| Routing | React Router v6 |
| State | Zustand |
| HTTP | Axios |
| Real-time | Socket.io Client |
| Maps | React-Leaflet, Leaflet, OpenStreetMap |
| Location | Browser Geolocation API, Nominatim |
| Backend | Node.js 22, Express 4 |
| Real-time server | Socket.io |
| Database | MongoDB, Mongoose |
| Authentication | JWT, HttpOnly cookies, bcryptjs |
| Validation | Zod |
| Upload handling | Multer |
| Media storage | ImageKit |
| Security | Helmet, CORS, Mongo sanitization, HPP, rate limiting |

## Application Structure

```text
ResolveX/
├── client/
│   └── src/
│       ├── api/
│       ├── app/routes/
│       ├── components/
│       ├── pages/
│       ├── socket/
│       ├── store/
│       └── utils/
└── server/
    └── src/
        ├── config/
        ├── controllers/
        ├── middleware/
        ├── models/
        ├── routes/
        ├── services/
        ├── socket/
        ├── utils/
        └── validators/
```

## Getting Started

### Requirements

- Node.js 22
- npm
- MongoDB
- ImageKit account
- Modern browser with geolocation support
- HTTPS or localhost for camera and geolocation features

### 1. Configure the Backend

```bash
cd server
npm install
cp .env.example .env
```

Configure `server/.env`:

```dotenv
NODE_ENV=development
PORT=5000
HOST=0.0.0.0
CLIENT_URL=http://localhost:5173
CLIENT_URL_EXTRA=

MONGODB_URI=<mongodb-connection-string>

JWT_ACCESS_SECRET=<long-random-access-secret>
JWT_REFRESH_SECRET=<different-long-random-refresh-secret>
JWT_ACCESS_EXPIRES=24h
JWT_REFRESH_EXPIRES=7d
COOKIE_SAME_SITE=lax

IMAGEKIT_PUBLIC_KEY=<imagekit-public-key>
IMAGEKIT_PRIVATE_KEY=<imagekit-private-key>
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/<imagekit-id>

ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=<admin-password>
ADMIN_NAME=ResolveX Admin
```

Start the backend:

```bash
npm run dev
```

The API runs at:

```text
http://localhost:5000
```

Health endpoint:

```text
http://localhost:5000/api/v1/health
```

### 2. Seed an Administrator

Set the `ADMIN_*` values in `server/.env`, then run:

```bash
npm run seed:admin
```

### 3. Configure the Frontend

In another terminal:

```bash
cd client
npm install
cp .env.example .env
npm run dev
```

Configure `client/.env`:

```dotenv
VITE_API_BASE_URL=/api/v1
VITE_SOCKET_URL=
```

The frontend runs at:

```text
http://localhost:5173
```

Vite proxies:

- `/api` to `http://localhost:5000`
- `/socket.io` to `http://localhost:5000`

## Production Build

```bash
cd client
npm run build

cd ../server
NODE_ENV=production npm start
```

The React build is written to `client/dist/`. When the directory exists, the Express server serves the frontend and supports SPA routing.

For separate frontend and backend deployments:

- Set `VITE_API_BASE_URL`
- Set `VITE_SOCKET_URL` if necessary
- Configure `CLIENT_URL` and `CLIENT_URL_EXTRA`
- Ensure cookies and CORS settings match the deployed domains
- Use HTTPS when deploying camera or geolocation features

## API Overview

Base URL:

```text
http://localhost:5000/api/v1
```

| Route Group | Purpose |
|---|---|
| `/health` | API health check |
| `/auth` | Registration, login, refresh, logout, and identity |
| `/issues` | Issue CRUD, location search, upvotes, and images |
| `/comments` | Comment and reply operations |
| `/users` | User account operations |
| `/notifications` | Notification retrieval and updates |
| `/search` | Issue search |
| `/analytics` | Issue analytics |
| `/admin` | Moderation, user, and administrator operations |

### Issue Image Endpoints

```text
POST   /api/v1/issues/:id/images
DELETE /api/v1/issues/:id/images/:fileId
```

The upload endpoint accepts up to five files using the `images` multipart field.

## Default Roles

| Role | Capabilities |
|---|---|
| `user` | Report issues, comment, upvote, edit owned reports, and receive notifications |
| `moderator` | Moderate issues and update issue statuses |
| `admin` | Perform moderation and manage roles and suspended users |

## Available Scripts

### Frontend

```bash
npm run dev
npm run build
npm run lint
npm run lint:fix
npm run format
npm run format:check
```

### Backend

```bash
npm run dev
npm start
npm run seed:admin
npm run reset:password
npm run lint
npm run lint:fix
npm run format
npm run format:check
npm test
```

## Security and Deployment Notes

- Never commit JWT secrets, MongoDB credentials, or ImageKit private keys.
- Keep `IMAGEKIT_PRIVATE_KEY` exclusively on the server.
- Camera and geolocation access require user permission.
- Camera capture generally requires HTTPS or localhost.
- Configure CORS origins for deployed frontend domains.
- Use appropriate cookie settings for same-site or cross-site frontend/API deployments.
- Review ImageKit storage usage and configure retention policies where required.
- Moderate and validate user-generated content before public deployment.

