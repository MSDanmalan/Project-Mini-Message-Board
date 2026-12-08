CREATE TABLE IF NOT EXISTS public.messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_name VARCHAR(100) NOT NULL
    CHECK (author_name ~ '[^[:space:]]'),
  message_text TEXT NOT NULL
    CHECK (message_text ~ '[^[:space:]]')
    CHECK (char_length(message_text) <= 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
