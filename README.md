# HRFlow — HR & Internal Communication Platform

Next.js 14 (App Router) · TypeScript (strict) · Prisma · MongoDB · Tailwind CSS.

Features: registration/login with persistent sessions, RBAC (Admin / HR Manager / Employee) enforced on the server, employee management with soft-deactivation, hierarchical departments with cycle prevention, attendance (clock in/out), leave workflow with audit trail, a unified messaging system (employee/department in every direction) with hierarchy-aware visibility, secure file attachments, role-aware dashboard, audit log, dark mode (system), Docker support.

> Deep-dive on every principle, pattern and trade-off: **[docs/ENGINEERING.md](docs/ENGINEERING.md)**

## Setup

```bash
git clone <your-repo-url> hrflow && cd hrflow
npm install                      # also runs `prisma generate`
cp .env.example .env             # then edit values (see below)
```

### MongoDB (must be a replica set)
Prisma uses transactions, which MongoDB only supports on replica sets. Easiest options:

- **Docker (local):** `docker compose up -d mongo` (starts a single-node replica set `rs0`), and use  
  `DATABASE_URL="mongodb://localhost:27017/hrflow?replicaSet=rs0&directConnection=true"`
- **MongoDB Atlas:** free cluster, paste its connection string (include the database name).

### Prisma, seed, run
```bash
npx prisma db push               # creates collections and indexes
npm run db:seed                  # demo org + users (wipes data!)
npm run dev                      # http://localhost:3000
```
Production: `npm run build && npm start`. Type-check: `npm run typecheck`.

Full stack in Docker: `AUTH_SECRET=$(openssl rand -base64 32) docker compose up --build`.

### Demo accounts (after seeding; password `Password123!`)
| Email | Role | Notes |
|---|---|---|
| admin@hrflow.test | Admin | Heads "Organization" |
| hr@hrflow.test | HR Manager | Heads Human Resources |
| rita@hrflow.test | Employee | Heads Recruitment |
| alice@ / bob@hrflow.test | Employee | Recruitment; have a **private** thread |
| oscar@hrflow.test | Employee | Heads Operations |

The first account registered on an empty database becomes Admin.

### Environment variables
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | MongoDB connection string (replica set) |
| `AUTH_SECRET` | 32+ chars; signs session JWTs (`openssl rand -base64 32`) |
| `NEXT_PUBLIC_APP_URL` | Public base URL |
| `STORAGE_DIR` | Private directory for uploads (default `.storage`) |
| `APP_TIMEZONE` | Timezone defining an attendance "day" (default `Africa/Lagos`) |

## Architecture at a glance

```
src/
  app/            routes only: pages, layouts, route handlers (thin)
    (auth)/ (dashboard)/ api/
  modules/        business logic per domain: schemas.ts (Zod) · service.ts (rules + DB) · actions.ts (server actions)
    auth employees departments attendance leave messaging(visibility.ts) audit dashboard
  components/     ui primitives, layout, messaging client components
  lib/            db, auth (session/current-user), permissions, storage (port + local adapter), errors, action helpers
prisma/           schema.prisma, seed.ts
```

Request flow: `page / server action / route handler` → **Zod parse** → `service` (permission check + business rules + Prisma) → typed result → UI. Authorization lives in services, never only in the UI.

- **Authentication:** bcrypt (12 rounds) hashes; stateless JWT (HS256, `jose`) in an `httpOnly`, `SameSite=Lax`, `Secure`-in-prod cookie. Only the employee id is in the token; the user (role, status) is reloaded from the DB each request, so deactivation/role changes apply instantly. Edge middleware does a cheap signature gate; services do the real checks. Login is rate limited and timing-safe.
- **Authorization:** role matrix in `lib/permissions` (`can` / `assertCan`) + department-scoped rules in `modules/messaging/visibility.ts`.
- **Database:** Employee doubles as the login account. Departments store `parentId` **and** a materialised `ancestorIds` path (details in docs). Attendance has a unique `(employeeId, date)` index. Messaging = `Conversation → Participants / Messages → Attachments`. See `prisma/schema.prisma` (commented).
- **Department hierarchy:** forward (`children`) and backward (`ancestors`) navigation; moves are validated against the target's ancestor path (no self-parent, no cycles) and rewrite descendants' paths in one transaction.
- **Messaging:** every conversation is a set of *parties* (employee or department). A deterministic `key` gives one thread per pair. `PRIVATE` (employee↔employee) is readable only by its two participants. `DEPARTMENTAL` is also readable by members of a participating department, heads of it **or any ancestor**, and Admins.
- **File attachments:** validated (allow-list, size, count, magic bytes), stored under random UUID keys outside the web root (`StorageProvider` port; local disk adapter, S3-ready), metadata in MongoDB, delivered only through `/api/attachments/:id` after an access check.
- **State management:** server components + server actions own server state; local `useState` for UI; **no global store** — nothing needs to be shared across distant client components. Messages use short polling behind a small seam (replaceable by WebSocket/SSE).

## Assumptions
- **Department head:** one head per department, any non-deactivated employee (not required to be a member). Head authority covers the department **and all descendants**. Deactivating or moving a head out vacates the headship.
- **Deactivation:** soft (`status=INACTIVE`); blocks login and new messages to them; clears headship; all history retained and attributed. Reversible.
- **Attendance:** one record per employee per local day (`APP_TIMEZONE`), created at clock-in. Clock-out is only possible for today's record. "Absent" = active, not present, not on approved leave.
- **Leave:** statuses `PENDING → APPROVED | REJECTED | CANCELLED`. Overlap is checked against the requester's own PENDING/APPROVED requests. Start date cannot be in the past; max 365 days. Nobody can review their own request. No leave-balance accounting.
- **Message visibility:** see Messaging above. Admins can read departmental but **never** private conversations. Employee→Department: members of the receiving department and its head chain see it, not the sender's own department chain.
- **Sending as a department:** only Admins, or heads of that department/ancestor, can send on behalf of a department; the real author is always recorded.
- **File access:** allowed iff the user may access the attachment's conversation.
- Registration is open and creates `EMPLOYEE` accounts (first user is Admin); HR/Admin can create accounts with a role.

## Tradeoffs (short list — full discussion in docs/ENGINEERING.md)
| Decision | Why | Alternative |
|---|---|---|
| Custom JWT cookie auth | Small, auditable, DB-fresh authz | NextAuth (more features, more surface) |
| Server actions + a few route handlers | Fewer layers, progressive enhancement | Full REST/tRPC API |
| Materialised ancestor path | O(1) upward resolution, 1-query subtree | Recursive queries (unsupported in Mongo/Prisma) |
| Polling for realtime | Works on any host; trivially correct | Socket.io/Pusher (needs stateful infra) |
| Local-disk storage adapter | Zero setup | S3/R2 via the same interface |
| In-memory rate limiter | Simple | Redis for multi-instance |

## Known limitations / next steps
No email, notifications, unread counts, message reactions, PWA/offline, or automated tests yet. Before production: object storage, Redis rate limiting, antivirus scanning for uploads, CSRF/origin audit for route handlers, observability, tests (unit for `visibility`/`moveDepartment`, integration for services), pagination for the directory pickers.
