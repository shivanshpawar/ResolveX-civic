# ResolveX Backend API Contract

The development API runs at `http://localhost:5000/api/v1`. Browser requests include credentials. Both `accessToken` and `refreshToken` are HttpOnly cookies. A trusted browser origin is required for cross-site credentialed writes.

## Response Envelope

### Success

```json
{
  "success": true,
  "data": {},
  "meta": {},
  "message": "optional"
}
```

### Error

```json
{
  "success": false,
  "message": "Error message",
  "details": null
}
```

---

## Auth

### `POST /auth/register`

- Access: Public
- Body:

```json
{
  "fullName": "Test User",
  "email": "test@example.com",
  "password": "TestPass123"
}
```

The response contains the signed-in user's profile. Each IP can submit 10 registration attempts per 15 minutes, including successful registrations. Passwords must be well-formed Unicode and 8–128 UTF-16 code units long.

### `POST /auth/login`

- Access: Public
- Body:

```json
{
  "email": "test@example.com",
  "password": "TestPass123"
}
```

Sign-in creates a separate session per device and returns the profile in `data`. Login has an independent quota of 20 failed requests per IP every 15 minutes.

### `POST /auth/session`

Returns the current profile or `data: null` for a guest. With an expired access cookie and a valid refresh cookie, this endpoint rotates the refresh token. Use it on page load and before retrying a protected request once.

### `POST /auth/refresh`

Rotates both cookies and returns `{ "success": true }`. Access lasts up to 15 minutes. The refresh lifetime defaults to seven days from sign-in. Rotation preserves the original expiry time.

Both endpoints can return 409 if another request just rotated the same cookie. The losing response sets no cookies. Wait for the winning response and use `/auth/session` with current cookies. Reuse outside the three-second overlap revokes that login. An invalid refresh returns 401 on `/auth/refresh`.

### `POST /auth/logout`

Revokes the current session, disconnects its sockets and clears both cookies. Other devices remain signed in.

### `GET /auth/me`

- Access: Auth required
- Returns: current user summary in `data`

---

## Issues

A public report includes its ID, title, description, category, public status, address, coordinates, dates, counts, `hasUpvoted` and `isOwner`. The display profile in `reportedBy` has only `fullName` and `avatarUrl` when available. Public photos include `url` and `thumbnailUrl`. The owner and staff also receive the per-report image `id` for deletion and any applicable rejection reason. Internal reviewer and ImageKit fields stay on the server.

### `GET /issues/map`

Pass the previous `meta.nextCursor` as `cursor` until the server returns null. Each public pin contains `_id`, title, category, status, latitude and longitude. Compare `meta.revision` to the `map:join` acknowledgement to detect changes during the initial load.

### `POST /issues/reverse-geocode`

Sign-in is required. Send numeric `latitude` and `longitude` and read the suggested address from `data.location`.

### `GET /issues`

- Access: Public
- Query:
  - `page`, `limit`
  - `category`
  - `status`
  - `search` (Mongo text search)
  - `sort` = `newest | oldest | most_upvoted`
  - `userId` (own reports or staff access only)
- Returns:
  - `data`: issue array
  - `meta`: pagination

### `GET /issues/:id`

- Access: Public
- Returns: single issue in `data`

### `POST /issues`

- Access: Signed-in resident with the `user` role
- Body:

```json
{
  "title": "Broken street light",
  "description": "Not working since 4 days",
  "category": "Street Light",
  "location": "Main Road Ward 7",
  "latitude": 19.076,
  "longitude": 72.8777
}
```

### `PATCH /issues/:id`

Owners can edit their reports. Only moderators and administrators can review a report or set a rejection reason. The following is a staff request.


```json
{
  "status": "in_progress"
}
```

### `DELETE /issues/:id`

- Access: Owner or admin

### `GET /issues/nearby/search`

- Access: Public
- Query:
  - `lat` (required)
  - `lng` (required)
  - `radiusKm` (default 5)

### `PUT /issues/:id/upvote` and `DELETE /issues/:id/upvote`

Use PUT to add a vote and DELETE to remove it. Both require sign-in and can be retried. POST still adds a vote for older clients. Clients that relied on toggling must switch to explicit methods.

```json
{
  "success": true,
  "data": { "upvoted": true, "upvotes": 12 }
}
```

### `POST /issues/:id/images`

Owners, moderators and administrators can send up to five `images` parts as multipart form data, with a maximum of five saved images per report. Use still JPEG, PNG or WebP files up to 25 megapixels, 10 MiB each and 20 MiB per batch. The response contains only photo URLs and thumbnails. Reload the report to get the image IDs.

Report and avatar uploads share a limit of 12 attempts per account per 15 minutes. Invalid images return 400, oversized requests 413, exhausted quotas 429 and busy workers 503.

### `DELETE /issues/:id/images/:imageId`

The owner, a moderator or an administrator can remove one image using the `id` returned on the report. The server also accepts the legacy file identifier on records where it matches.

---

## Comments

### `GET /comments/issue/:issueId`

- Access: Public
Comments appear in creation order. Each carries an `isOwner` flag. The `userId` field holds a display profile or null for a deleted comment.

### `POST /comments/issue/:issueId`

- Access: Auth required
- Body:

```json
{
  "text": "Please fix urgently",
  "parentId": null
}
```

- Notes:
  - max nesting depth = 3
  - creates notification for issue owner (if commenter is different)

### `PATCH /comments/:id`

- Access: Comment owner
- Body:

```json
{
  "text": "Updated comment"
}
```

### `DELETE /comments/:id`

- Access: Owner or `moderator/admin`
- Behavior: soft delete (`text = "[deleted]"`)

---

## Users / Profile

### `GET /users/me`

- Access: Auth required

### `PATCH /users/me`

- Access: Auth required
- Body (at least one field):

```json
{
  "fullName": "New Name",
  "phone": "9999999999",
  "address": "Address",
  "bio": "Bio"
}
```

### `PATCH /users/me/password`

- Access: Auth required
- Body:

```json
{
  "currentPassword": "OldPass123",
  "newPassword": "NewPass1234"
}
```

Changing the password revokes every session on the account. Sign in again with the new password.

### `POST /users/me/avatar`

- Access: Auth required
- Content-Type: `multipart/form-data`
- Field: `avatar` (one image under the same format, byte and pixel limits as report photos)

### `GET /users/me/dashboard`

- Access: Auth required
- Returns summary counters and recent issues

---

## Notifications

### `GET /notifications`

- Access: Auth required
- Returns:
  - `data`: notifications array
  - `meta.unreadCount`: number

### `PATCH /notifications/:id/read`

- Access: Auth required

### `POST /notifications/read-all`

- Access: Auth required

---

## Search + Saved Searches

### `GET /search`

- Access: Public
- Query:
  - `query`
  - `category`
  - `status`
  - `sort` = `relevance | newest | oldest | upvotes`
  - `startDate` / `endDate`
  - `page`, `limit`

### `GET /search/suggestions?q=...`

- Access: Public

### `GET /search/saved`

- Access: Auth required

### `POST /search/saved`

- Access: Auth required
- Body:

```json
{
  "name": "Street Light New",
  "query": "street light",
  "filters": {
    "status": "new",
    "category": "Street Light"
  },
  "notifyNewResults": true
}
```

### `DELETE /search/saved/:id`

- Access: Auth required

---

## Analytics

### `GET /analytics/summary`

- Access: Public
- Returns total/open/resolved counters

### `GET /analytics/trends?days=30`

- Access: Public
- Returns grouped daily creation counts

### `GET /analytics/categories`

- Access: Public
- Returns category distribution

### `GET /analytics/status-distribution`

- Access: Public

### `GET /analytics/top-issues?limit=10`

- Access: Public

### `GET /analytics/resolution-metrics`

- Access: Public

---

## Admin

Admin route prefix: `/admin`

### Shared Guard

- All admin routes require `requireAuth` + `requireRole("admin", "moderator")` at router level.

### Admin/Moderator routes

- `GET /admin/stats`
- `GET /admin/issues`
- `PATCH /admin/issues/:id`  
  Body:
  ```json
  {
    "status": "resolved",
    "rejectionReason": "optional"
  }
  ```
- `POST /admin/issues/bulk-moderate`
  ```json
  {
    "issueIds": ["<issueId1>", "<issueId2>"],
    "status": "in_review",
    "rejectionReason": "optional"
  }
  ```

### Admin-only routes

- `GET /admin/users`
- `PATCH /admin/users/:id/role`
  ```json
  {
    "role": "moderator"
  }
  ```
- `PATCH /admin/users/:id/suspend`
  ```json
  {
    "suspended": true
  }
  ```

---

## Socket.IO events

Connect with credentials from a trusted origin. Guest sockets can follow public changes. Private rooms are assigned by the server after session validation. The client cannot choose a recipient or staff role.

| Subscription | Events and payload |
| --- | --- |
| All clients | `issue:created` carries the new issue ID. |
| `map:join` and `map:leave` | `map:change` carries an issue ID and a public pin, or null for removal. |
| `issue:join` and `issue:leave` with a 24-digit hexadecimal report ID | `issue:updated`, `issue:deleted`, `comment:created`, `comment:updated` and `comment:deleted` carry IDs. Refetch the corresponding resource. `upvote:changed` includes the total. |
| Authenticated session | `notification:new` goes to the recipient. Staff events require the current role. `account:suspended` precedes disconnection. |

A guest connection receives `session:anonymous`. When access expires, the server disconnects the socket. Recheck `/auth/session` before reconnecting for private events.
