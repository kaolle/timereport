package com.timereport.todo.application.port.in;

import com.timereport.todo.domain.MonthlyTodo;

import java.time.YearMonth;
import java.util.List;

public interface MonthlyTodos {
    List<MonthlyTodo> list(YearMonth month);

    MonthlyTodo save(MonthlyTodo requested);
}
