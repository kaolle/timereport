package com.timereport.todo.application.port.out;

import com.timereport.todo.domain.MonthlyTodo;

import java.time.YearMonth;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MonthlyTodoRepository {
    List<MonthlyTodo> list(YearMonth month);

    Optional<MonthlyTodo> find(YearMonth month, UUID id);

    Optional<MonthlyTodo> save(MonthlyTodo requested);
}
