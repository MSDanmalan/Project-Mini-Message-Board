# Mini Message Board: Engineering Case Study

## 1. Project Overview

Mini Message Board is a small server-rendered discussion board. Visitors can create messages, browse the feed, and open individual messages. PostgreSQL stores the messages between requests. The deployed application is available at the [Render live demo](https://mini-message-board-ytyo.onrender.com/).

## 2. Problem and Goals

The project began as a minimal Express message board and was extended into a deployable application with persistent storage and a cohesive interface. The engineering goals were to keep the stack small, validate input on the server, use stable database-generated message IDs, and make database failures and process shutdown behavior predictable.

## 3. Technology Stack and Responsibilities

- **Node.js** runs the application.
- **Express 5** parses URL-encoded forms, serves static assets, mounts routes, renders views, and handles request errors.
- **EJS** renders the homepage, message form, message list, and detail page. Escaped interpolation is used for user-provided content.
- **PostgreSQL** stores messages in `public.messages`.
- **`pg`** provides the reusable connection pool and parameterized SQL interface.
- **CSS and browser JavaScript** implement responsive light/dark presentation, theme preference, message counting, and the delete confirmation dialog.
- **Render** hosts the live web service. The deployed service is configured to connect to **Neon PostgreSQL** using runtime environment variables.

## 4. System Architecture

The application separates HTTP handling from persistence. Express routes validate and interpret requests, then call the message-store functions. EJS turns route data into HTML; CSS and JavaScript are served as static files. The message store issues SQL through a shared `pg.Pool`.

## 5. Architecture Diagram

```mermaid
flowchart LR
  browser["Browser / client"]
  render["Render web service<br/>Node.js process"]

  subgraph appLayer["Application layer"]
    express["Express app<br/>middleware and error handler"]
    routes["Routes<br/>home · new · list · detail · delete"]
    ejs["EJS views"]
    assets["Static assets<br/>CSS and browser JavaScript"]
    store["Message store<br/>db/messages.js"]
  end

  subgraph persistence["Persistence layer"]
    config["Database config<br/>db/config.js"]
    pool["pg.Pool<br/>timeouts · verified TLS"]
    neon[("Neon PostgreSQL<br/>public.messages")]
  end

  runtime["Render environment<br/>PORT · PG* · MESSAGE_DELETE_PASSWORD"]
  caPath["Trusted CA file<br/>path from PGSSLROOTCERT"]

  browser -->|HTTPS request| render
  render --> express
  express --> routes
  routes -->|render data| ejs
  ejs -->|HTML response| browser
  express -->|static asset request| assets
  assets -->|CSS / JavaScript| browser
  routes -->|message operations| store
  store -->|SQL through pool| pool
  pool -->|verified TLS connection| neon
  neon -->|query results| pool
  pool --> store
  store --> routes
  runtime -->|PORT and optional delete password| express
  runtime -->|PostgreSQL settings and CA path| config
  config -->|reads certificate at configured path| caPath
  config -->|pool options incl. CA| pool
```

Render provides the public deployment endpoint and runtime configuration. The Node process itself starts an HTTP listener on `0.0.0.0` at the validated `PORT`; public HTTPS is provided by the hosting edge.

## 6. Request and Data Flow

### Create a message

1. `GET /new` renders the EJS form.
2. `POST /new` reads `messageUser` and `messageText` from the URL-encoded body, trims them, and checks for non-empty values and the 100-character author and 5,000-character message limits.
3. The route calls `createMessage`. The data layer performs a parameterized `INSERT` and returns the generated ID and stored fields.
4. The route redirects to `/` only after insertion succeeds.

### List and view messages

1. `GET /` calls `getAllMessages` and renders the homepage.
2. The query sorts by `created_at DESC, id DESC`, so the newest messages appear first, with ID as a stable tie-breaker.
3. Homepage links use the database-generated ID to open `GET /message/:messageId`.
4. The detail route validates the BIGINT ID format and range, looks up one row, then renders the detail view. Invalid and nonexistent IDs receive 404 responses.

There is also a legacy `GET /message` list route that renders `views/message.ejs`; the redesigned main feed is at `/`.

### Delete a message

The detail page opens a confirmation dialog and submits the administrator password in the body of `POST /message/:messageId/delete`. The route validates the ID, rejects deletion if `MESSAGE_DELETE_PASSWORD` is absent or empty, and compares the submitted and configured values using SHA-256 digests with `crypto.timingSafeEqual`. It calls `deleteMessageById`, which runs a parameterized `DELETE FROM public.messages ... RETURNING id`. A successful deletion redirects to `/`; a missing row returns 404.

This is a shared-password gate for deletion, not a user authentication or authorization system. There are no accounts, sessions, roles, or per-user permissions.

## 7. Database Design and Persistence

`db/schema.sql` creates one table, `public.messages`:

| Column | Type and rule |
| --- | --- |
| `id` | `BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `author_name` | `VARCHAR(100) NOT NULL`; check constraint rejects whitespace-only values |
| `message_text` | `TEXT NOT NULL`; check constraints reject whitespace-only values and text longer than 5,000 characters |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` |

`db/messages.js` maps database rows to the view-facing `{ id, user, text, added }` shape. List, insert, lookup, and delete statements use `public.messages`; dynamic values such as author, text, and ID are passed as positional parameters. The application uses a single reusable pool rather than opening a client for each request.

PostgreSQL `BIGINT` IDs are treated as strings at the route boundary and are validated with `BigInt` before lookup or deletion. This avoids unsafe JavaScript number conversion for large IDs.

## 8. Application Structure and Separation of Concerns

- `app.js` configures Express, URL-encoded body parsing, static asset serving, EJS, route mounting, startup, and shutdown.
- `routes/` contains the home, creation, and message routes. Each route delegates data operations to the injected message store.
- `db/config.js` validates connection settings and loads the configured CA file. `db/pool.js` creates and closes the pool. `db/messages.js` owns SQL and row mapping.
- `views/` contains the EJS pages and shared header/theme initialization partials.
- `public/` contains page styles and small browser scripts; no frontend framework is used.
- `test/messages.test.js` exercises routes, queries, configuration, rendering, and server lifecycle behavior.

## 9. Security and Reliability

- SQL values are parameterized, and EJS uses escaped output for message authors and content.
- Message IDs are validated before reaching the data layer. Request validation is performed server-side; database constraints provide an additional length and non-whitespace check.
- PostgreSQL connection settings come from environment variables. The app reads the CA file referenced by `PGSSLROOTCERT` and configures TLS with `rejectUnauthorized: true`; it does not disable certificate verification. The CA file is external to the repository and must be obtained from a trusted source.
- `MESSAGE_DELETE_PASSWORD` is optional and deletion is disabled when unset or empty. Password input is sent in the POST body, not a URL, and is not written by the browser code to local or session storage.
- The app does not implement user accounts, CSRF tokens, rate limiting, or password-attempt throttling. Use a strong deletion password and deploy behind HTTPS; consider Origin/Fetch Metadata checks and rate controls before broader public use.
- Connection and query/statement timeouts have bounded defaults and can be configured with `PGCONNECT_TIMEOUT_MS` and `PGQUERY_TIMEOUT_MS`.

## 10. Error Handling and Graceful Shutdown

Routes forward asynchronous database errors to Express error middleware. Clients receive generic 500 responses; diagnostic failures are logged server-side. Invalid request bodies and oversized bodies receive client errors. Invalid or missing message IDs receive 404 responses.

The HTTP server reports startup errors through its `error` event. On `SIGINT` or `SIGTERM`, the app closes the HTTP server and pool. Shutdown has a 10-second deadline; if resources do not close in time, active HTTP connections are closed and the process is forced to exit.

## 11. Testing Strategy

`npm test` runs the Node.js test suite in `test/messages.test.js`. It uses fake pools to assert SQL, parameters, mapping, ordering, and route behavior without a live database. Tests also cover EJS escaping, delete-password handling, the delete dialog lifecycle through a lightweight browser API stub, port validation, startup errors, timeouts, and bounded shutdown.

These tests do not verify connectivity to Neon or run PostgreSQL integration tests. They also do not replace browser-based visual, keyboard, or assistive-technology testing.

## 12. Production Deployment

The live web service is deployed on Render at [mini-message-board-ytyo.onrender.com](https://mini-message-board-ytyo.onrender.com/). The application reads Render's `PORT`, validates it, and binds to `0.0.0.0`; it defaults to `8080` for local use.

The deployed database is Neon PostgreSQL. The Render service must receive the required `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, and `PGSSLROOTCERT` settings through its environment configuration. `PGSSLROOTCERT` must point to a trusted certificate file available to the running service. Apply `db/schema.sql` to the Neon database before serving requests. Optional timeout and deletion-password variables can also be configured. Secrets and certificate contents are not stored in the repository.

## 13. Engineering Decisions and Trade-offs

- **Direct SQL instead of an ORM:** keeps the project small and makes query shape, ordering, and parameterization visible.
- **A message-store module:** isolates SQL and row mapping from Express routes while keeping the interface small enough to inject fake pools in tests.
- **Database-generated IDs:** gives messages stable unique identifiers and avoids using author names as identity.
- **One optional shared deletion password:** avoids adding accounts or session infrastructure to a small project, but is not suitable for multi-user administration and has no built-in rate limit.
- **Server-rendered EJS:** keeps page delivery simple and avoids a frontend build system, at the cost of less client-side navigation.

## 14. Limitations and Future Improvements

The current implementation has no pagination, edit workflow, user identity, per-user administration, deletion rate limit, CSRF/Origin defense, health endpoint, or live PostgreSQL integration suite. The `/message` list route also retains its earlier minimal template alongside the newer homepage.

Planned improvements are pagination, automated browser accessibility and responsive checks, rate limiting and request-origin protection for deletion, and an integration test against an isolated PostgreSQL instance. These are not currently implemented.
