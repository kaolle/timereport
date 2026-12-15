package com.timereport.todo.application.service;

import com.timereport.todo.domain.MonthlyTodo;

public class MonthlyTodoConflict extends RuntimeException {
    private final MonthlyTodo current;

    public MonthlyTodoConflict(MonthlyTodo current) {
        this.current = current;
    }

    public MonthlyTodo current() {
        return current;
    }
}
