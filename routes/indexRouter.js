const { Router } = require("express");

const links = [
  { href: "/", text: "Home" },
  { href: "/new", text: "New" },
];

function createIndexRouter(messageStore) {
  const indexRouter = Router();

  indexRouter.get("/", async (req, res, next) => {
    try {
      const messages = await messageStore.getAllMessages();
      return res.render("index", { messages, links });
    } catch (error) {
      return next(error);
    }
  });

  return indexRouter;
}

module.exports = createIndexRouter;
