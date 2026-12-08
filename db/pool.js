const { Pool } = require("pg");
const { createPoolConfig } = require("./config");

const pool = new Pool(createPoolConfig());

pool.on("error", () => {
  console.error("Unexpected error from an idle PostgreSQL connection.");
});

async function closePool() {
  await pool.end();
}

module.exports = { pool, closePool };
