package com.timereport.todo.domain;

import lombok.Builder;

import java.time.YearMonth;
import java.util.Objects;
import java.util.UUID;

@Builder(toBuilder = true)
public record MonthlyTodo(UUID id, YearMonth month, int position, String text, boolean done, int version,
                          UUID changeId) {
    public MonthlyTodo {
        Objects.requireNonNull(id);
        Objects.requireNonNull(month);
        Objects.requireNonNull(changeId);
        text = Objects.requireNonNull(text).strip();
        if (month.getYear() < 1 || month.getYear() > 9999 || position < 0 || text.length() > 240 || version < 1) {
            throw new IllegalArgumentException("Ogiltig uppgift.");
        }
        // Keep a versioned deletion marker with no description to reject stale edits.
        if (text.isEmpty()) done = false;
    }
}
