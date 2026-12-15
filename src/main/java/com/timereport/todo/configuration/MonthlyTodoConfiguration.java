package com.timereport.todo.configuration;

import com.timereport.todo.application.port.in.MonthlyTodos;
import com.timereport.todo.application.port.out.MonthlyTodoRepository;
import com.timereport.todo.application.service.MonthlyTodoService;
import jakarta.enterprise.inject.Produces;
import jakarta.inject.Singleton;

public class MonthlyTodoConfiguration {
    @Produces
    @Singleton
    MonthlyTodos monthlyTodos(MonthlyTodoRepository repository) {
        return new MonthlyTodoService(repository);
    }
}
