const { Router } = require("express");

const MAX_BIGINT_ID = 9223372036854775807n;

function isValidMessageId(value) {
  if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value)) {
    return false;
  }

  return BigInt(value) <= MAX_BIGINT_ID;
}

function createMessageRouter(messageStore) {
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

  return messageRouter;
}

module.exports = createMessageRouter;
