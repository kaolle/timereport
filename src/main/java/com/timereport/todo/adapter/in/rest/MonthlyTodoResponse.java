package com.timereport.todo.adapter.in.rest;

import com.timereport.todo.domain.MonthlyTodo;
import lombok.Builder;

import java.util.UUID;

@Builder
public record MonthlyTodoResponse(UUID id, int position, String text, boolean done, int version) {
    static MonthlyTodoResponse from(MonthlyTodo item) {
        return MonthlyTodoResponse.builder().id(item.id()).position(item.position())
                .text(item.text()).done(item.done()).version(item.version()).build();
    }
}
