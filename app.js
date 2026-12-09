const express = require("express");
const path = require("node:path");
const createIndexRouter = require("./routes/indexRouter");
const createNewRouter = require("./routes/newRouter");
const createMessageRouter = require("./routes/messageRouter");

const SHUTDOWN_DEADLINE_MS = 10000;
const DEFAULT_PORT = 8080;

function getPort(env = process.env) {
  const configuredPort = env.PORT;
  if (configuredPort === undefined) return DEFAULT_PORT;

  if (typeof configuredPort !== "string" || !/^\d+$/.test(configuredPort)) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const port = Number(configuredPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  return port;
}

function createApp(messageStore) {
  const app = express();

  app.use(express.urlencoded({ extended: true }));
  app.use("/assets", express.static(path.join(__dirname, "public")));
  app.set("views", path.join(__dirname, "views"));
  app.set("view engine", "ejs");

  app.use("/new", createNewRouter(messageStore));
  app.use("/message", createMessageRouter(messageStore));
  app.use("/", createIndexRouter(messageStore));

  app.use(handleAppError);

  return app;
}

function handleAppError(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
    const message = error.status === 413
      ? "The request body is too large."
      : "Invalid request body.";
    return res.status(error.status).send(message);
  }

  console.error("Request failed while accessing the message board.", error);
  return res.status(500).send("Something went wrong. Please try again later.");
}

function startHttpServer(app, port, closePool, options = {}) {
  const logger = options.logger || console;
  const setExitCode = options.setExitCode || ((code) => { process.exitCode = code; });
  const server = app.listen(port, "0.0.0.0");
  let handledError = false;

  server.once("listening", () => {
    logger.log(`My Express app - listening on port ${port}!`);
  });

  server.on("error", (error) => {
    if (handledError) return;
    handledError = true;
    const code = typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
      ? error.code
      : "UNKNOWN";
    logger.error(`Could not start the HTTP server on port ${port} (${code}).`);
    setExitCode(1);

    Promise.resolve()
      .then(closePool)
      .catch(() => logger.error("Could not close the PostgreSQL pool after startup failed."));
  });

  return server;
}

function createShutdownHandler(server, closePool, options = {}) {
  const deadlineMs = options.deadlineMs || SHUTDOWN_DEADLINE_MS;
  const logger = options.logger || console;
  const setExitCode = options.setExitCode || ((code) => { process.exitCode = code; });
  const forceExit = options.forceExit || ((code) => process.exit(code));
  let shutdownPromise;
  let poolClosePromise;

  const closePoolOnce = () => {
    if (!poolClosePromise) {
      try {
        poolClosePromise = Promise.resolve(closePool());
      } catch (error) {
        poolClosePromise = Promise.reject(error);
      }
    }
    return poolClosePromise;
  };

  return (signal) => {
    if (shutdownPromise) return shutdownPromise;

    logger.log(`Received ${signal}; closing the server and database pool.`);
    shutdownPromise = new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(deadline);
        resolve();
      };

      const deadline = setTimeout(() => {
        logger.error("Shutdown deadline exceeded; forcing process exit.");
        try {
          if (typeof server.closeAllConnections === "function") {
            server.closeAllConnections();
          }
        } catch {
          logger.error("Could not close active HTTP connections before the deadline.");
        }
        closePoolOnce().catch(() => {
          logger.error("Could not close the PostgreSQL pool before the shutdown deadline.");
        });
        setExitCode(1);
        forceExit(1);
        finish();
      }, deadlineMs);

      server.close((error) => {
        if (error) {
          logger.error("Could not close the HTTP server cleanly.");
          setExitCode(1);
        }

        closePoolOnce()
          .catch(() => {
            logger.error("Could not close the PostgreSQL pool cleanly.");
            setExitCode(1);
          })
          .finally(finish);
      });
    });

    return shutdownPromise;
  };
}

function registerShutdownSignals(shutdown, processObject = process) {
  processObject.on("SIGINT", () => shutdown("SIGINT"));
  processObject.on("SIGTERM", () => shutdown("SIGTERM"));
}

if (require.main === module) {
  const port = getPort();
  const { createMessageStore } = require("./db/messages");
  const { pool, closePool } = require("./db/pool");
  const messageStore = createMessageStore(pool);
  const app = createApp(messageStore);
  const server = startHttpServer(app, port, closePool);
  const shutdown = createShutdownHandler(server, closePool);
  registerShutdownSignals(shutdown);
}

module.exports = {
  createApp,
  createShutdownHandler,
  getPort,
  handleAppError,
  registerShutdownSignals,
  startHttpServer,
};
