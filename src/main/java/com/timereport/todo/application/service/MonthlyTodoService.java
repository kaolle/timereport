package com.timereport.todo.application.service;

import com.timereport.todo.application.port.in.MonthlyTodos;
import com.timereport.todo.application.port.out.MonthlyTodoRepository;
import com.timereport.todo.domain.MonthlyTodo;

import java.time.YearMonth;
import java.util.List;

public class MonthlyTodoService implements MonthlyTodos {
    private final MonthlyTodoRepository repository;

    public MonthlyTodoService(MonthlyTodoRepository repository) {
        this.repository = repository;
    }

    @Override
    public List<MonthlyTodo> list(YearMonth month) {
        return repository.list(month);
    }

    @Override
    public MonthlyTodo save(MonthlyTodo requested) {
        return repository.save(requested).orElseGet(() -> {
            var current = repository.find(requested.month(), requested.id()).orElse(null);
            if (requested.equals(current)) return current;
            throw new MonthlyTodoConflict(current);
        });
    }
}
