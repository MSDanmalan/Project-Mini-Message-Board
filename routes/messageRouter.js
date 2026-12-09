const { Router } = require("express");
const { createHash, timingSafeEqual } = require("node:crypto");

const MAX_BIGINT_ID = 9223372036854775807n;

function isValidMessageId(value) {
  if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value)) {
    return false;
  }

  return BigInt(value) <= MAX_BIGINT_ID;
}

function passwordsMatch(submittedPassword, configuredPassword) {
  if (typeof submittedPassword !== "string") return false;

  const submittedDigest = createHash("sha256").update(submittedPassword, "utf8").digest();
  const configuredDigest = createHash("sha256").update(configuredPassword, "utf8").digest();
  return timingSafeEqual(submittedDigest, configuredDigest);
}

function createMessageRouter(messageStore, deletePassword = process.env.MESSAGE_DELETE_PASSWORD) {
  const messageRouter = Router();

  messageRouter.get("/", async (req, res, next) => {
    try {
      const messages = await messageStore.getAllMessages();
      return res.render("message", { messages });
    } catch (error) {
      return next(error);
    }
  });

  messageRouter.get("/:messageId", async (req, res, next) => {
    const { messageId } = req.params;
    if (!isValidMessageId(messageId)) {
      return res.status(404).send("Message not found.");
    }

    try {
      const message = await messageStore.getMessageById(messageId);
      if (!message) {
        return res.status(404).send("Message not found.");
      }
      return res.render("messageDetails", { message });
    } catch (error) {
      return next(error);
    }
  });

  messageRouter.post("/:messageId/delete", async (req, res, next) => {
    const { messageId } = req.params;
    if (!isValidMessageId(messageId)) {
      return res.status(404).send("Message not found.");
    }

    if (typeof deletePassword !== "string" || deletePassword.length === 0) {
      return res.status(503).send("Message deletion is not configured.");
    }

    const submittedPassword = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body.adminPassword
      : undefined;
    if (!passwordsMatch(submittedPassword, deletePassword)) {
      return res.status(403).send("Admin password is missing or incorrect.");
    }

    try {
      const deleted = await messageStore.deleteMessageById(messageId);
      if (!deleted) {
        return res.status(404).send("Message not found.");
      }
      return res.redirect("/");
    } catch (error) {
      return next(error);
    }
  });

  return messageRouter;
}

module.exports = createMessageRouter;
