const { Router } = require("express");

const MAX_AUTHOR_LENGTH = 100;
const MAX_MESSAGE_LENGTH = 5000;

function createNewRouter(messageStore) {
  const newRouter = Router();

  newRouter.get("/", (req, res) => res.render("form", { error: null }));

  newRouter.post("/", async (req, res, next) => {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const author = typeof body.messageUser === "string"
      ? body.messageUser.trim()
      : "";
    const text = typeof body.messageText === "string"
      ? body.messageText.trim()
      : "";

    if (!author || !text || author.length > MAX_AUTHOR_LENGTH || text.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).render("form", {
        error: "Enter an author name (up to 100 characters) and a message (up to 5000 characters).",
        messageUser: author,
        messageText: text,
      });
    }

    try {
      await messageStore.createMessage({ user: author, text });
      return res.redirect("/");
    } catch (error) {
      return next(error);
    }
  });

  return newRouter;
}

module.exports = createNewRouter;
