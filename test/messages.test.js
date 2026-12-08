const assert = require("node:assert/strict");
const test = require("node:test");
const { EventEmitter } = require("node:events");
const ejs = require("ejs");
const path = require("node:path");
const { createMessageStore } = require("../db/messages");
const { createPoolConfig } = require("../db/config");
const {
  createShutdownHandler,
  handleAppError,
  registerShutdownSignals,
  startHttpServer,
} = require("../app");
const createIndexRouter = require("../routes/indexRouter");
const createMessageRouter = require("../routes/messageRouter");
const createNewRouter = require("../routes/newRouter");

const rows = [
  {
    id: "42",
    author_name: "Ada",
    message_text: "Hello",
    created_at: new Date("2026-12-01T12:00:00Z"),
  },
];

function findHandler(router, method, routePath) {
  const layer = router.stack.find((entry) =>
    entry.route?.path === routePath && entry.route.methods[method],
  );
  assert.ok(layer, `Expected ${method.toUpperCase()} ${routePath} route`);
  return layer.route.stack[0].handle;
}

function makeResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    render(view, locals) {
      this.rendered = { view, locals };
      return this;
    },
    redirect(location) {
      this.redirectedTo = location;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

test("message store lists newest-first with mapped fields", async () => {
  let query;
  const store = createMessageStore({
    async query(sql, values) {
      query = { sql, values };
      return { rows };
    },
  });

  const messages = await store.getAllMessages();

  assert.match(query.sql, /FROM public\.messages/);
  assert.match(query.sql, /ORDER BY created_at DESC, id DESC/);
  assert.deepEqual(query.values, undefined);
  assert.equal(messages[0].id, "42");
  assert.equal(messages[0].user, "Ada");
  assert.equal(messages[0].text, "Hello");
  assert.equal(messages[0].added, rows[0].created_at);
});

test("message store parameterizes inserts and returns the created message", async () => {
  let query;
  const store = createMessageStore({
    async query(sql, values) {
      query = { sql, values };
      return { rows };
    },
  });
  const text = "Hi'); DROP TABLE messages; --";

  const message = await store.createMessage({ user: "Ada", text });

  assert.match(query.sql, /INSERT INTO public\.messages/);
  assert.match(query.sql, /VALUES \(\$1, \$2\)/);
  assert.deepEqual(query.values, ["Ada", text]);
  assert.equal(message.id, "42");
  assert.equal(message.text, "Hello");
});

test("message store parameterizes lookup by stable ID", async () => {
  let query;
  const store = createMessageStore({
    async query(sql, values) {
      query = { sql, values };
      return { rows };
    },
  });

  const message = await store.getMessageById("42");

  assert.match(query.sql, /FROM public\.messages/);
  assert.match(query.sql, /WHERE id = \$1/);
  assert.deepEqual(query.values, ["42"]);
  assert.equal(message.user, "Ada");
});

test("home route renders persisted messages", async () => {
  const expected = [{ id: "42", user: "Ada", text: "Hello", added: rows[0].created_at }];
  const router = createIndexRouter({ async getAllMessages() { return expected; } });
  const response = makeResponse();

  await findHandler(router, "get", "/")({}, response, assert.fail);

  assert.equal(response.rendered.view, "index");
  assert.deepEqual(response.rendered.locals.messages, expected);
});

test("message list route retrieves messages from the store", async () => {
  const expected = [{ id: "42", user: "Ada", text: "Hello", added: rows[0].created_at }];
  const router = createMessageRouter({ async getAllMessages() { return expected; } });
  const response = makeResponse();

  await findHandler(router, "get", "/")({}, response, assert.fail);

  assert.equal(response.rendered.view, "message");
  assert.deepEqual(response.rendered.locals.messages, expected);
});

test("new message route rejects empty input and does not insert", async () => {
  let insertCount = 0;
  const router = createNewRouter({
    async createMessage() { insertCount += 1; },
  });
  const response = makeResponse();

  await findHandler(router, "post", "/")(
    { body: { messageUser: "  ", messageText: "hello" } },
    response,
    assert.fail,
  );

  assert.equal(response.statusCode, 400);
  assert.equal(response.rendered.view, "form");
  assert.equal(insertCount, 0);
});

test("new message route treats missing or malformed bodies as invalid input", async (t) => {
  let insertCount = 0;
  const router = createNewRouter({ async createMessage() { insertCount += 1; } });
  const post = findHandler(router, "post", "/");

  for (const [name, body] of [
    ["missing body", undefined],
    ["null body", null],
    ["non-object body", "messageUser=Ada"],
    ["array body", []],
  ]) {
    await t.test(name, async () => {
      const response = makeResponse();
      await post({ body }, response, assert.fail);
      assert.equal(response.statusCode, 400);
      assert.equal(response.rendered.view, "form");
      assert.equal(insertCount, 0);
    });
  }
});

test("malformed URL-encoded parser errors return a client error", () => {
  const response = makeResponse();
  handleAppError(
    Object.assign(new Error("internal parser detail"), {
      status: 400,
      type: "entity.parse.failed",
    }),
    {},
    response,
    assert.fail,
  );

  assert.equal(response.statusCode, 400);
  assert.equal(response.body, "Invalid request body.");
});

test("new message route inserts trimmed content before redirecting", async () => {
  let inserted;
  const router = createNewRouter({
    async createMessage(message) { inserted = message; },
  });
  const response = makeResponse();

  await findHandler(router, "post", "/")(
    { body: { messageUser: " Ada ", messageText: " Hello " } },
    response,
    assert.fail,
  );

  assert.deepEqual(inserted, { user: "Ada", text: "Hello" });
  assert.equal(response.redirectedTo, "/");
});

test("new message route does not redirect when insertion fails", async () => {
  const databaseError = new Error("insert failed");
  const router = createNewRouter({
    async createMessage() { throw databaseError; },
  });
  const response = makeResponse();
  let forwardedError;

  await findHandler(router, "post", "/")(
    { body: { messageUser: "Ada", messageText: "Hello" } },
    response,
    (error) => { forwardedError = error; },
  );

  assert.equal(forwardedError, databaseError);
  assert.equal(response.redirectedTo, undefined);
});

test("detail route renders one message found by ID", async () => {
  let requestedId;
  const message = { id: "42", user: "Ada", text: "Hello", added: rows[0].created_at };
  const router = createMessageRouter({
    async getMessageById(id) { requestedId = id; return message; },
  });
  const response = makeResponse();

  await findHandler(router, "get", "/:messageId")(
    { params: { messageId: "42" } },
    response,
    assert.fail,
  );

  assert.equal(requestedId, "42");
  assert.equal(response.rendered.view, "messageDetails");
  assert.deepEqual(response.rendered.locals.message, message);
});

test("detail route returns 404 for invalid and missing IDs", async (t) => {
  let lookupCount = 0;
  const router = createMessageRouter({
    async getMessageById() { lookupCount += 1; return null; },
  });
  const detailHandler = findHandler(router, "get", "/:messageId");

  await t.test("invalid ID", async () => {
    const response = makeResponse();
    await detailHandler({ params: { messageId: "not-an-id" } }, response, assert.fail);
    assert.equal(response.statusCode, 404);
    assert.equal(lookupCount, 0);
  });

  await t.test("missing message", async () => {
    const response = makeResponse();
    await detailHandler({ params: { messageId: "99" } }, response, assert.fail);
    assert.equal(response.statusCode, 404);
    assert.equal(lookupCount, 1);
  });
});

test("database errors are passed to Express error handling", async () => {
  const databaseError = new Error("database unavailable");
  const router = createIndexRouter({
    async getAllMessages() { throw databaseError; },
  });
  const response = makeResponse();
  let forwardedError;

  await findHandler(router, "get", "/")({}, response, (error) => {
    forwardedError = error;
  });

  assert.equal(forwardedError, databaseError);
  assert.equal(response.rendered, undefined);
});

test("EJS templates render ID-based detail links and a single message", async () => {
  const message = { id: "42", user: "Ada", text: "Hello", added: rows[0].created_at };
  const indexHtml = await ejs.renderFile(path.join(__dirname, "../views/index.ejs"), {
    messages: [message],
    links: [{ href: "/", text: "Home" }],
  });
  const detailHtml = await ejs.renderFile(path.join(__dirname, "../views/messageDetails.ejs"), {
    message,
  });

  assert.match(indexHtml, /href="\/message\/42"/);
  assert.match(detailHtml, /Hello/);
  assert.match(detailHtml, /Ada/);
});

function databaseEnvironment(overrides = {}) {
  return {
    PGHOST: "db.example.test",
    PGPORT: "5432",
    PGDATABASE: "message_board",
    PGUSER: "message_board_user",
    PGPASSWORD: "test-placeholder",
    PGSSLROOTCERT: "/local/provider-ca.pem",
    ...overrides,
  };
}

test("database config uses finite timeout defaults and verified TLS", () => {
  const config = createPoolConfig(databaseEnvironment(), () => "test CA");

  assert.equal(config.connectionTimeoutMillis, 5000);
  assert.equal(config.query_timeout, 15000);
  assert.equal(config.statement_timeout, 15000);
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(config.ssl.ca, "test CA");
});

test("database config accepts bounded timeout overrides", () => {
  const config = createPoolConfig(databaseEnvironment({
    PGCONNECT_TIMEOUT_MS: "2000",
    PGQUERY_TIMEOUT_MS: "30000",
  }), () => "test CA");

  assert.equal(config.connectionTimeoutMillis, 2000);
  assert.equal(config.query_timeout, 30000);
  assert.equal(config.statement_timeout, 30000);
});

test("database config rejects invalid ports and timeout settings", async (t) => {
  for (const port of ["0", "65536", "5432.5", "invalid"]) {
    await t.test(`PGPORT=${port}`, () => {
      assert.throws(
        () => createPoolConfig(databaseEnvironment({ PGPORT: port }), () => "test CA"),
        /PGPORT must be an integer/,
      );
    });
  }

  for (const timeout of ["0", "120001", "1.5", "invalid"]) {
    await t.test(`PGQUERY_TIMEOUT_MS=${timeout}`, () => {
      assert.throws(
        () => createPoolConfig(databaseEnvironment({ PGQUERY_TIMEOUT_MS: timeout }), () => "test CA"),
        /PGQUERY_TIMEOUT_MS must be an integer/,
      );
    });
  }
});

test("HTTP server startup errors are handled without logging raw details", async () => {
  const fakeServer = new EventEmitter();
  const logs = [];
  let closedPool = 0;
  let exitCode;
  const server = startHttpServer(
    { listen: () => fakeServer },
    8080,
    async () => { closedPool += 1; },
    {
      logger: { log() {}, error(message) { logs.push(message); } },
      setExitCode(code) { exitCode = code; },
    },
  );

  assert.equal(server, fakeServer);
  fakeServer.emit("error", Object.assign(new Error("sensitive internal detail"), {
    code: "EADDRINUSE",
  }));
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(closedPool, 1);
  assert.equal(exitCode, 1);
  assert.match(logs[0], /EADDRINUSE/);
  assert.doesNotMatch(logs.join(" "), /sensitive internal detail/);
});

test("shutdown is bounded and closes server and pool once across repeated signals", async () => {
  let serverCloseCount = 0;
  let poolCloseCount = 0;
  let forcedExitCode;
  const fakeServer = {
    close(callback) {
      serverCloseCount += 1;
      setImmediate(() => callback());
    },
  };
  const shutdown = createShutdownHandler(
    fakeServer,
    async () => { poolCloseCount += 1; },
    {
      deadlineMs: 100,
      logger: { log() {}, error() {} },
      setExitCode() {},
      forceExit(code) { forcedExitCode = code; },
    },
  );

  const first = shutdown("SIGTERM");
  const repeated = shutdown("SIGINT");
  assert.equal(first, repeated);
  await first;

  assert.equal(serverCloseCount, 1);
  assert.equal(poolCloseCount, 1);
  assert.equal(forcedExitCode, undefined);
});

test("shutdown signal listeners remain installed for repeated signals", () => {
  const fakeProcess = new EventEmitter();
  const signals = [];
  registerShutdownSignals((signal) => signals.push(signal), fakeProcess);

  fakeProcess.emit("SIGTERM");
  fakeProcess.emit("SIGTERM");
  fakeProcess.emit("SIGINT");

  assert.deepEqual(signals, ["SIGTERM", "SIGTERM", "SIGINT"]);
});

test("shutdown forces exit and attempts pool close when the deadline expires", async () => {
  let closeAllCount = 0;
  let poolCloseCount = 0;
  let forcedExitCode;
  let exitCode;
  const fakeServer = {
    close() {},
    closeAllConnections() { closeAllCount += 1; },
  };
  const shutdown = createShutdownHandler(
    fakeServer,
    () => {
      poolCloseCount += 1;
      return new Promise(() => {});
    },
    {
      deadlineMs: 5,
      logger: { log() {}, error() {} },
      setExitCode(code) { exitCode = code; },
      forceExit(code) { forcedExitCode = code; },
    },
  );

  await shutdown("SIGTERM");

  assert.equal(closeAllCount, 1);
  assert.equal(poolCloseCount, 1);
  assert.equal(exitCode, 1);
  assert.equal(forcedExitCode, 1);
});
