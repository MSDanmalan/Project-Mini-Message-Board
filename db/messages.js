function toMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    user: row.author_name,
    text: row.message_text,
    added: row.created_at,
  };
}

function createMessageStore(pool) {
  return {
    async getAllMessages() {
      const result = await pool.query(
        `SELECT id, author_name, message_text, created_at
         FROM public.messages
         ORDER BY created_at DESC, id DESC`,
      );
      return result.rows.map(toMessage);
    },

    async createMessage({ user, text }) {
      const result = await pool.query(
        `INSERT INTO public.messages (author_name, message_text)
         VALUES ($1, $2)
         RETURNING id, author_name, message_text, created_at`,
        [user, text],
      );
      return toMessage(result.rows[0]);
    },

    async getMessageById(id) {
      const result = await pool.query(
        `SELECT id, author_name, message_text, created_at
         FROM public.messages
         WHERE id = $1`,
        [id],
      );
      return toMessage(result.rows[0]);
    },

    async deleteMessageById(id) {
      const result = await pool.query(
        `DELETE FROM public.messages
         WHERE id = $1
         RETURNING id`,
        [id],
      );
      return result.rows.length > 0;
    },
  };
}

module.exports = { createMessageStore };
