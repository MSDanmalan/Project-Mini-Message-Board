const fs = require("node:fs");

const REQUIRED_SETTINGS = [
  "PGHOST",
  "PGPORT",
  "PGDATABASE",
  "PGUSER",
  "PGPASSWORD",
  "PGSSLROOTCERT",
];
const DEFAULT_CONNECT_TIMEOUT_MS = 5000;
const DEFAULT_QUERY_TIMEOUT_MS = 15000;
const MAX_TIMEOUT_MS = 120000;

function parseIntegerSetting(name, value, { min, max, defaultValue } = {}) {
  if ((value === undefined || value === "") && defaultValue !== undefined) {
    return defaultValue;
  }

  if (!/^\d+$/.test(value || "")) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

function createPoolConfig(env = process.env, readFile = fs.readFileSync) {
  const missingSettings = REQUIRED_SETTINGS.filter((name) => !env[name]);
  if (missingSettings.length > 0) {
    throw new Error(
      `Missing required PostgreSQL environment variables: ${missingSettings.join(", ")}`,
    );
  }

  const port = parseIntegerSetting("PGPORT", env.PGPORT, {
    min: 1,
    max: 65535,
  });
  const connectionTimeoutMillis = parseIntegerSetting(
    "PGCONNECT_TIMEOUT_MS",
    env.PGCONNECT_TIMEOUT_MS,
    { min: 1, max: MAX_TIMEOUT_MS, defaultValue: DEFAULT_CONNECT_TIMEOUT_MS },
  );
  const queryTimeoutMillis = parseIntegerSetting(
    "PGQUERY_TIMEOUT_MS",
    env.PGQUERY_TIMEOUT_MS,
    { min: 1, max: MAX_TIMEOUT_MS, defaultValue: DEFAULT_QUERY_TIMEOUT_MS },
  );

  let caCertificate;
  try {
    caCertificate = readFile(env.PGSSLROOTCERT, "utf8");
  } catch (error) {
    throw new Error(
      `Could not read the PostgreSQL CA certificate at the path set by PGSSLROOTCERT: ${error.message}`,
    );
  }

  return {
    host: env.PGHOST,
    port,
    database: env.PGDATABASE,
    user: env.PGUSER,
    password: env.PGPASSWORD,
    connectionTimeoutMillis,
    query_timeout: queryTimeoutMillis,
    statement_timeout: queryTimeoutMillis,
    ssl: {
      rejectUnauthorized: true,
      ca: caCertificate,
    },
  };
}

module.exports = { createPoolConfig };
