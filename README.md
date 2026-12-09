# Mini Message Board

A small discussion board built with Express, EJS, and PostgreSQL. Visitors can post messages, browse the newest entries, and read individual messages.

## Live Demo

**[Open the live application](https://mini-message-board-ytyo.onrender.com/)** · [GitHub repository](https://github.com/MSDanmalan/Project-Mini-Message-Board)

## Application Screenshots

| Homepage · light | Homepage · dark |
| --- | --- |
| ![Homepage on desktop in the light theme](docs/images/homepage-desktop-light.png) | ![Homepage on desktop in the dark theme](docs/images/homepage-desktop.png) |

| Homepage · mobile | Create message · desktop |
| --- | --- |
| ![Homepage on a mobile viewport](docs/images/homepage-mobile.png) | ![Create message page on desktop](docs/images/create-message-desktop.png) |

| Create message · mobile | Message detail · desktop |
| --- | --- |
| ![Create message page on a mobile viewport](docs/images/create-message-mobile.png) | ![Message detail page on desktop](docs/images/message-detail-desktop.png) |

![Message detail page on a mobile viewport](docs/images/message-detail-mobile.png)

## Features

- Create messages with an author name and up to 5,000 characters of text.
- Store and list messages from PostgreSQL, newest first.
- Open a message by its database-generated ID.
- Switch between light and dark themes; the preference is saved in the browser.
- Optionally enable password-protected message deletion with `MESSAGE_DELETE_PASSWORD`.

## Tech Stack

- Node.js, Express 5, and EJS
- PostgreSQL through `pg` and a reusable connection pool
- Vanilla JavaScript and CSS for the interface
- Render for the live web service; Neon PostgreSQL for the deployed database

## Architecture

Express routes validate requests and call a message data-access module. EJS renders the pages, and Express serves the frontend assets. The application connects to PostgreSQL through a configured `pg.Pool`.

See the [engineering case study](docs/casestudy.md) for the request flow, database design, security decisions, deployment, and trade-offs.

## Getting Started

### Prerequisites

- Node.js and npm
- A PostgreSQL database and a trusted CA certificate or CA bundle for its TLS connection
- `psql` to apply the schema from the command line

### Clone and install

```sh
git clone https://github.com/MSDanmalan/Project-Mini-Message-Board.git
cd Project-Mini-Message-Board
npm ci
```

### Configure the environment

The application does not load `.env` files automatically. Copy the example, edit the PostgreSQL values and trusted CA path, then export the variables in a POSIX shell:

```sh
cp .env.example .env
# Edit .env before continuing.
set -a
. ./.env
set +a
```

Set `MESSAGE_DELETE_PASSWORD` to a strong secret only if you want to enable deletion. Leave it empty to keep deletion disabled. Keep `.env` and credentials out of source control.

### Create the database table

Apply the schema to the selected PostgreSQL database before starting the app. With the PostgreSQL variables loaded above:

```sh
PGSSLMODE=verify-full psql -f db/schema.sql
```

The schema creates `public.messages`. For Neon, `PGHOST` can be the hostname of either the pooled or direct endpoint. The application requires `PGSSLROOTCERT` to point to a trusted CA certificate or CA bundle; the repository's `ca.pem` is not included in a clean checkout. Obtain and verify the appropriate certificate from your database provider.

### Run locally

```sh
npm start
```

The server uses the numeric `PORT` environment variable when provided and defaults to port `8080`. It binds to `0.0.0.0` for hosting-platform compatibility.

## Running Tests

```sh
npm test
```

The tests use fake database pools and do not require a PostgreSQL connection.

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `PGHOST` | Yes | PostgreSQL hostname; for Neon, use the chosen pooled or direct endpoint. |
| `PGPORT` | Yes | PostgreSQL port, usually `5432`. |
| `PGDATABASE` | Yes | Database name. |
| `PGUSER` | Yes | Database role. |
| `PGPASSWORD` | Yes | Database password. |
| `PGSSLROOTCERT` | Yes | Path to a trusted CA certificate or CA bundle. TLS verification is enabled. |
| `PGCONNECT_TIMEOUT_MS` | No | Connection timeout in milliseconds; default `5000`. |
| `PGQUERY_TIMEOUT_MS` | No | Query and statement timeout in milliseconds; default `15000`. |
| `PORT` | No | HTTP port, integer `1`–`65535`; default `8080`. |
| `MESSAGE_DELETE_PASSWORD` | No | Shared password required for deletion. Absent or empty disables deletion. |

## Project Structure

```text
app.js                 Express setup, startup, and shutdown
db/                    PostgreSQL configuration, pool, queries, and schema
routes/                Homepage, creation, listing, detail, and delete handlers
views/                 EJS pages and shared layout partials
public/css/             Page styles and theme tokens
public/js/              Theme, character counter, and delete-dialog behavior
test/                   Node.js test suite
docs/images/            Screenshots of the deployed application
docs/casestudy.md       Detailed engineering case study
```

## Security Considerations

- Database reads and writes use parameterized SQL. PostgreSQL TLS certificate verification is enabled; do not disable it to work around certificate errors.
- Keep credentials in deployment environment settings or a local ignored `.env` file. Do not commit secrets or unverified certificates.
- Deletion uses one optional shared password, not user accounts, sessions, or role-based authorization. Use a strong password and expose the app over HTTPS. The app does not currently add rate limiting to deletion attempts.

## Future Improvements

Planned, not implemented: pagination for larger message lists, browser-level accessibility and interaction tests, deletion-attempt rate limiting, and a CSRF/Origin defense for destructive requests.
