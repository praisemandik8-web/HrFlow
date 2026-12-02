# HRFlow — Engineering Principles, Design Patterns, Trade-offs & Decisions

Use this as your review-discussion cheat sheet. Each section says **what** we did, **why**, and **what we gave up**.

---

## 1. Guiding principles

| Principle | How it shows up in HRFlow |
|---|---|
| **Separation of concerns** | `app/` = routing/UI only. `modules/<domain>/` = schemas (validation), service (rules + persistence), actions (transport). `lib/` = cross-cutting infrastructure. |
| **Single source of truth** | Role capabilities live only in `lib/permissions`. Message access lives only in `canAccessConversation`. Upload limits in `lib/storage/limits.ts` (shared by server and client). |
| **Defence in depth** | Edge middleware (signature) → server action/route auth (`requireUser`) → service permission check (`assertCan`) → DB constraints (unique indexes). UI hiding is cosmetic. |
| **Fail closed / least privilege** | Employees have *no* permissions in the matrix by default. Private conversations have no override, not even for Admin. Unknown file types are rejected (allow-list). |
| **Make illegal states unrepresentable** | `@@unique([employeeId, date])` makes duplicate clock-ins impossible; `ancestorIds` check makes cycles impossible; leave status transitions are a table, terminal states have no edges. |
| **Parse, don't validate** | Every boundary parses `unknown` into typed data with Zod (`formToObject` → `schema.parse`). Types flow UI → action → service → Prisma without `any`. |
| **Idempotency & atomicity** | Compare-and-set updates (`updateMany where status = PENDING`), transactions for multi-document changes, unique keys for find-or-create races. |
| **KISS / YAGNI** | No global state library, no Redux, no GraphQL, no microservices. Extension seams (storage port, polling hook) are cheap and placed where change is *likely*. |
| **DRY, but not prematurely** | `formAction`, `<Form>`, `<Field>` remove repeated form plumbing; domain rules are not abstracted until two real users exist. |
| **Secure by default** | httpOnly cookies, bcrypt, rate limiting, generic auth errors, no stack traces to users, magic-byte checks, private no-store file delivery. |
| **Errors are data** | Domain errors (`AppError` subclasses) carry safe messages and HTTP status; unknown errors are logged and masked. |

SOLID, concretely:
- **S** — `visibility.ts` only answers "who may see/speak"; `service.ts` orchestrates; `uploads.ts` only validates files.
- **O** — Add a new storage backend by implementing `StorageProvider`; add a role by extending the matrix; neither edits business code.
- **L** — Any `StorageProvider` is substitutable (save/read/remove contract).
- **I** — Small interfaces/functions (`can`, `assertCan`, `canAccessConversation`) instead of one god "PermissionService".
- **D** — Services depend on the `storage` abstraction and on `db` (Prisma client) via one module, not on concrete disk calls or env parsing.

---

## 2. Architecture

**Modular monolith, layered inside each module.**

```
Transport (page / server action / route handler)
   └─ parse with Zod                    ← input boundary
       └─ Service (use-case)            ← permission check + business rules + transactions
           └─ Prisma (persistence)      ← constraints/indexes as last line of defence
```

- *Why a monolith:* one team, one deploy, strong consistency (leave approval + audit, attendance rules). Modules have one-way dependencies (e.g. `dashboard` → `attendance`, `messaging`; never the reverse) so they can be extracted later.
- *Server/client boundary:* pages are **server components** that call services directly (no API round-trip, no waterfall). Client components exist only where interactivity requires it: `Form`/`Field` (pending + errors), `NavLinks` (active route), `MessageThread` (polling, upload progress), `NewConversationForm` (dynamic fields).
- *Why server actions for mutations:* typed end-to-end, CSRF-protected by Next (origin check), progressive enhancement, no hand-written fetch/DTO layer. *Why route handlers for messages/attachments:* they need streaming-ish multipart, incremental GET (polling), upload progress via XHR, and binary responses — things server actions are poor at.
- *How it evolves:* extract `messaging` first (it has different scaling characteristics) behind its service API; swap polling for a pub/sub gateway; move uploads to presigned object-storage URLs.

---

## 3. Authentication & authorization

**Authentication.** bcrypt (cost 12). Stateless JWT (HS256 via `jose`) stored in `httpOnly; SameSite=Lax; Secure(prod)` cookie, 7-day TTL. Token holds **only the employee id**. `getCurrentUser()` reloads the employee each request (wrapped in React `cache`, so one query per request).
- *Trade-off:* stateless JWT can't be revoked individually. We neutralise the main risk by re-checking `status`/`role` in the DB each request (deactivation is immediate). Cost: one indexed `findUnique` per request. Alternative: DB-backed sessions (revocation list, device management) — preferable if you need "log out everywhere".
- Login: rate limited per email, generic "invalid email or password", dummy-hash compare to flatten timing, deactivated message only after a correct password.
- *Why not NextAuth:* the spec allows custom auth; a ~60-line implementation is easy to reason about and defend. NextAuth would be the choice for OAuth/SSO.

**Authorization = RBAC + scoped rules (ABAC-lite).**
1. *Role matrix* (`can(user, 'leave:review')`) for organisation-wide capabilities.
2. *Relationship rules* for resource-level decisions: "can I read this conversation?", "can I speak for this department?", "can I review this leave (not my own)?", "HR can't edit Admins".
3. Checked in **services**, so server actions, route handlers, and future jobs all inherit them.
- Not-found vs forbidden: conversation/attachment lookups return **404 for both** so the existence of a private thread isn't leaked.

---

## 4. Database design (Prisma + MongoDB)

**Modelling choices**

| Model | Decision | Reason / alternative |
|---|---|---|
| Employee | Also the login account (`passwordHash`, `role`) | One identity; avoids User↔Employee sync. Alternative: split `User` and `Employee` if one person can have several logins or non-employee users exist. |
| Employee deactivation | `status=INACTIVE` + `deactivatedAt`; never delete | Historical attendance/leave/messages/audit keep valid foreign keys and authorship. |
| Department tree | **Adjacency list (`parentId`) + materialised path (`ancestorIds`)** | See below. |
| Attendance | One doc per employee/day, `date` string in org timezone, unique `(employeeId,date)` | Atomic duplicate prevention; trivial range queries on a string key; avoids timezone off-by-one from midnight `Date`s. |
| LeaveRequest | Enum status + reviewer/reviewedAt/note on the doc; audit entries in `AuditLog` | Current state queryable cheaply; history in the log. Alternative: event-sourced status history table. |
| Conversation/Participant/Message/Attachment | Generic party model (below) | Spec asks for a reusable architecture that grows without rewrite. |
| AuditLog | Append-only, `actorId`, `action`, `entityType/Id`, JSON metadata | Cheap, schemaless detail; indexed by time and actor. |

**Department hierarchy (the key modelling question).** MongoDB has no recursive joins and Prisma has no `WITH RECURSIVE`. So each department stores:
- `parentId` — simple edits, children lookups, "forward" navigation (`children` relation).
- `ancestorIds: ObjectId[]` — root→parent path ("materialised path"/"ancestor array" pattern).

| Question | Answer in one indexed query |
|---|---|
| Ancestors of X ("backward") | `ids = X.ancestorIds` → `findMany({id:{in}})` |
| All descendants of X | `findMany({ancestorIds:{has:X}})` |
| Would moving X under Y create a cycle? | `Y.ancestorIds.includes(X)` or `Y == X` |
| Subtree of everything a head controls | `findMany({ancestorIds:{hasSome: headedIds}})` |

*Cost:* moving a department rewrites descendants' paths (done in one `$transaction`). Moves are rare; reads (message visibility, breadcrumbs) are frequent — the right trade. Alternatives: pure adjacency list (N+1 recursion in app code), nested sets (painful updates), closure table (extra collection, more writes).

**Indexing:** `Employee(email unique, departmentId, status, fullName)`, `Department(parentId, ancestorIds multikey, headId)`, `Attendance(unique employeeId+date, date)`, `LeaveRequest(requesterId+status, status+createdAt, startDate+endDate)`, `Conversation(key unique, kind+lastMessageAt)`, `Participant(conversationId, employeeId, departmentId)`, `Message(conversationId+createdAt)`, `Attachment(storageKey unique, conversationId)`, `AuditLog(createdAt, actorId+createdAt)`. Each matches a query the app actually runs.

**Larger datasets.** Cursor pagination (already cursor-based for messages; swap offset pagination for employees), search via Atlas Search / a dedicated index instead of `contains`, archive old attendance/audit by month (or time-series collection), denormalise counters where hot.

---

## 5. Messaging architecture

**Core idea: a conversation is a set of *parties*; a party is an employee or a department.**

```
Conversation { kind: PRIVATE | DEPARTMENTAL, key (unique), lastMessageAt }
 ├─ ConversationParticipant { type: EMPLOYEE|DEPARTMENT, employeeId? , departmentId? }
 └─ Message { senderId (real person), senderDepartmentId? (on behalf of), content }
      └─ Attachment { fileName, mimeType, size, storageKey, conversationId }
```

| Spec case | Parties | kind |
|---|---|---|
| Employee → Employee | E + E | PRIVATE |
| Employee → Department | E + D | DEPARTMENTAL |
| Department → Department | D + D | DEPARTMENTAL |
| Department → Employee | D + E (same thread as E→D) | DEPARTMENTAL |

All four go through one `startConversation` path. `key` = sorted party keys (`D:<id>|E:<id>`), so there is exactly one thread per pair, replies from either side join it, and find-or-create is race-safe (unique index + retry on P2002).
*Future expansion without rewrite:* group chats (more participants — drop/relax `key` for ad-hoc groups), read receipts (add `lastReadAt` to participant), reactions (new `Reaction` collection), threads (`parentMessageId`), message status.

**Visibility rule** (`visibility.ts`, a pure function + one scope query):
1. Direct employee participants → allowed.
2. `PRIVATE` → **nobody else** (no hierarchy, no admin override).
3. `DEPARTMENTAL` → also: members of a participant department; heads of a participant department **or any ancestor** (via `headedScope` = headed departments + descendants); Admin.

Example: Recruitment → Operations is readable by Recruitment members/head, HR head, Organization head (ancestors of Recruitment), and Operations members/head. Alice → Bob stays invisible to the HR head.

**Speaking for a department** is a separate permission (`canSpeakFor`): Admin or head of that department/ancestor. Members may *read* but not reply as the department. The real author is always stored in `senderId` (accountability).

**Realtime.** Spec: optional. Implemented as short polling (`GET ?after=<ISO>` every 4 s, paused when tab hidden, deduped by id, offline banner). It is behind one `merge()` function, so a WebSocket/SSE push can replace the interval without touching the rest.
*At scale:* stateless gateway fleet (WebSocket/SSE) + Redis/NATS pub-sub keyed by conversation; fan-out per participant *and* per visible department scope computed at subscribe time; presence in Redis; persist-then-publish (outbox) so no message is lost; shard messages by `conversationId`; paginate history by cursor.

---

## 6. File sharing

- **Port & adapter:** `StorageProvider { save, read, remove }` with a local-disk adapter. Switching to S3/R2 = new adapter (use presigned PUT for large files so bytes bypass the app server).
- **Metadata in MongoDB** (`fileName, mimeType, size, storageKey, uploadedById, messageId, conversationId`). `conversationId` is denormalised so authorization is one lookup.
- **Validation:** count (≤5), size (≤10 MB), extension allow-list → *server-assigned* MIME, **magic-byte signature check** (PDF/PNG/JPEG/GIF/ZIP-based Office/OLE), NUL-byte check for text, filename sanitised. Client-declared MIME is ignored. SVG/HTML deliberately excluded (script risk).
- **No guessable URLs:** keys are random UUIDs, never sent to the client; files live outside `public/`; downloads go through `/api/attachments/:id` → authenticate → authorise (= access to the conversation) → stream with `nosniff`, `private, no-store`, forced `attachment` disposition (inline only for images/PDF, with a restrictive CSP).
- **Consistency:** files are written first, DB transaction second; on DB failure the files are deleted (no orphans from failed sends). Residual risk: crash between the two steps leaves an orphan → periodic reconciliation job.
- *At scale:* presigned multipart uploads, virus scan queue (quarantine → available), CDN with signed URLs, lifecycle rules.

---

## 7. State management (explained as the spec requests)

| State | Where | Why |
|---|---|---|
| Employees, departments, leave, attendance, dashboard | **Server** (server components, re-fetched after `revalidatePath`) | Single source of truth; no cache invalidation bugs; no client bundle cost. |
| Form status, field errors | `useFormState` / `useFormStatus` | Built-in, tied to the action. |
| Filters/search/pagination | **URL** (`searchParams`, GET forms) | Shareable, back-button friendly, works without JS. |
| Message list, composer, files, upload progress | Local `useState` in `MessageThread` | Only that component needs it. |
| Current user | Server (`requireUser`) + props | Not duplicated into a client store. |

**Not used:** Redux/Zustand/Context — nothing is shared between distant client components, so a global store would add indirection and stale-copy risk. *Realtime updates* would still not need one: the socket handler calls the same `merge()` in the thread component; a Context/Zustand store becomes justified only if e.g. an unread badge in the nav must update from the same socket.

*Libraries chosen:* `zod` (runtime validation + inferred types), `jose` (Edge-compatible JWT), `bcryptjs` (pure JS, no native build), `tailwindcss` (consistent, small CSS). *Not chosen:* NextAuth (extra surface), React Query/SWR (server components cover reads; polling is ~20 lines), Socket.io (needs a custom server — poor fit for serverless Next).

---

## 8. Design patterns used

| Pattern | Where |
|---|---|
| **Layered / modular monolith** | `modules/*` |
| **Service layer (use-case)** | every `service.ts` |
| **Repository-lite** | Prisma client accessed only in services (a full repository layer would be ceremony here) |
| **Ports & Adapters (Hexagonal)** | `StorageProvider`; transport (actions / route handlers) is an adapter over services |
| **Strategy** | role → capability set (`MATRIX`); swappable storage |
| **State machine** | attendance (none→IN→OUT) and leave (`TRANSITIONS` table) |
| **Optimistic concurrency / compare-and-set** | `updateMany where status=PENDING`, `clockOut: null` |
| **Unit of work** | Prisma `$transaction` for moves, deactivation, message+attachments |
| **Materialised path** | `ancestorIds` |
| **Find-or-create with natural key** | `Conversation.key` |
| **DTO / anti-corruption** | `MessageDTO`, `toDTO` — the wire shape is not the DB shape |
| **Higher-order function / decorator** | `formAction(handler)` adds parsing-error mapping, masking, success message |
| **Singleton** | Prisma client in `lib/db.ts` (dev hot-reload safe) |
| **Facade** | `getDashboard` composes attendance/leave/messaging/audit |
| **Composite** | recursive `Branch` component renders the department tree |
| **Context provider** | `Form` shares action state with `Field` |
| **Result mapping** | `toErrorState` / `apiError`: exceptions → safe user messages |

---

## 9. Validation & error handling

- **Zod at every boundary** (auth, employee, department, leave, messages, filters, ids, dates, uploads). `objectId` regex prevents malformed ids reaching Prisma.
- **Defence layers for the same rule:** department cycles are blocked in the UI (options hidden), in the service (ancestor check); leave overlaps in the service; duplicate clock-in in the DB unique index.
- **Error taxonomy:** `Validation 422 · Unauthorized 401 · Forbidden 403 · NotFound 404 · Conflict 409 · RateLimited 429 · Internal 500`. User-facing text only from `AppError`; Prisma/unknown errors are logged server-side and replaced by a generic message (no stack, no schema details). Client shows network failures (offline banner, XHR `onerror`).
- **UI states:** `loading.tsx` skeleton, empty states with next action, "no search results", upload progress, success/error banners, `error.tsx`/`not-found.tsx`.

---

## 10. Security checklist (OWASP-oriented)

Broken access control → service-level checks, 404 for hidden resources · Cryptographic failures → bcrypt, signed cookie, `Secure` in prod · Injection → Prisma parameterisation + Zod · Insecure design → private-by-default messages, soft delete · Misconfiguration → security headers, `poweredByHeader:false`, no secrets in repo · Auth failures → rate limit, generic errors, immediate deactivation · Integrity → magic-byte checks, `nosniff`, no inline HTML/SVG · Logging → audit trail for HR-critical actions · CSRF → SameSite=Lax + Next's server-action origin check (route handlers are same-site + JSON/multipart only).

---

## 11. Scalability answers (100,000 employees)

- **Directory & search:** cursor pagination; text index → Atlas Search/Elastic with typeahead; recipient pickers become async search instead of a 500-row `<select>`.
- **Attendance:** write-heavy at shift start → unique index absorbs duplicates; shard/partition by month; dashboard aggregates precomputed (daily rollup job) instead of scanning.
- **Department scope:** `ancestorIds` multikey index keeps subtree lookups O(log n + k); cache `headedScope` per user in Redis (invalidate on head/move changes).
- **Messaging:** shard by `conversationId`; fan-out on read for departmental threads (visibility computed, not copied per user); unread counters per participant; archive old messages.
- **Uploads:** direct-to-object-storage presigned uploads, async AV scan, size tiers.
- **Realtime:** see §5.
- **Auth:** move rate limiting to Redis; optionally DB/Redis sessions.
- **Ops:** read replicas for dashboards, background workers (BullMQ) for emails/notifications/rollups, structured logging + tracing.

---

## 12. What was intentionally kept simple / next steps

Kept simple: polling instead of sockets; local disk storage; in-memory rate limiter; offset pagination on employees; open registration; no leave balances; audit logging inside services (not event-driven); single timezone.

Before production: automated tests (unit: `canAccessConversation`, `moveDepartment`, leave transitions; integration: services against a test replica set; e2e: private-message isolation), object storage + AV scanning, Redis, email + in-app notifications, unread counts, reactions, PWA/offline, API docs (OpenAPI for the two route families), CI (typecheck + tests), observability, backup/retention policy, optional MFA.

---

## 13. Likely interview questions → short answers

- *Why server-side authorization?* Hidden buttons don't stop direct POSTs; every service call re-checks.
- *Why does HR head see Recruitment's department messages but not Alice↔Bob?* `kind` + participant types: PRIVATE has no hierarchy path; DEPARTMENTAL resolves upward through `ancestorIds`.
- *Why store `ancestorIds` if you have `parentId`?* Mongo can't recurse; reads dominate writes.
- *How do you stop two clock-ins?* Unique `(employeeId,date)`; catch P2002 → friendly conflict.
- *How do you stop double approval?* Compare-and-set on `status = PENDING`.
- *Why no Redux?* Server owns the data; local state suffices; a global store would duplicate it.
- *How would you add realtime?* Replace the interval with a subscription that calls `merge()`; publish after the DB commit.
- *What if the DB write fails after file save?* Files are removed in the catch block; a reconciliation job covers crashes.
