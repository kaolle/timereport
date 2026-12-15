CREATE TABLE monthly_todos
(
    account_id     uuid    NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    id             uuid    NOT NULL,
    month          date    NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
    position       integer NOT NULL CHECK (position >= 0),
    description    text    NOT NULL CHECK (length(description) <= 240),
    done           boolean NOT NULL,
    version        integer NOT NULL CHECK (version > 0),
    last_change_id uuid    NOT NULL,
    PRIMARY KEY (account_id, id),
    CHECK (description <> '' OR NOT done)
);

CREATE INDEX monthly_todos_list_idx ON monthly_todos (account_id, month, position, id)
    WHERE description <> '';
