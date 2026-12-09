# Project-Mini-Message-Board

## PostgreSQL setup

Install the locked dependencies from the project root before configuring the
database or starting the app:

```sh
npm ci
```

Create a PostgreSQL database using your provider or a local PostgreSQL server.
For Neon, choose a pooled or direct endpoint in the Connect dialog and map its
details to these environment variables:

- `PGHOST`: hostname of the selected Neon endpoint, pooled or direct.
- `PGPORT`: `5432`.
- `PGDATABASE`: database name.
- `PGUSER`: database role.
- `PGPASSWORD`: database password.
- `PGSSLROOTCERT`: path to a trusted CA certificate or suitable system CA bundle.
- `PGCONNECT_TIMEOUT_MS` (optional): connection timeout in milliseconds; defaults to `5000`.
- `PGQUERY_TIMEOUT_MS` (optional): query and server statement timeout in milliseconds; defaults to `15000`.
- `MESSAGE_DELETE_PASSWORD` (optional): admin password required by the message deletion endpoint. Deletion is disabled when this value is absent or empty.

`PGPORT` must be an integer from 1 to 65535. Timeout values must be positive
integers up to 120000 milliseconds.

See `.env.example` for variable names and safe placeholders. The application does
not load `.env` files automatically. For local development, copy it to `.env`,
replace every placeholder, then load the values in your POSIX shell:

```sh
cp .env.example .env
# Edit .env and set real connection values and the verified CA certificate path.
set -a
. ./.env
set +a
```

Keep `.env` and credentials out of source control. Configure a strong
`MESSAGE_DELETE_PASSWORD` in the environment to enable message deletion. If it
is unset or empty, deletion remains disabled.

Apply the schema to the selected Neon database after configuring the database
variables and before starting the application:

```sh
PGSSLMODE=verify-full psql -f db/schema.sql
```

The schema creates `public.messages` and can be applied again safely. Start
the application with:

```sh
npm start
```

TLS certificate verification is enabled. Do not disable it to work around
certificate errors. `ca.pem` is not included in a clean checkout. Set
`PGSSLROOTCERT` to a trusted system CA bundle or obtain the correct CA certificate
from your database provider and verify its source before using it. Do not
distribute an unverified certificate.

On shutdown, the app waits up to 10 seconds for active HTTP requests and the
database pool to close, then forces process exit if the deadline is exceeded.

## Tests

Run the tests with `npm test`. They use fake database pools and do not require a
live PostgreSQL connection.
