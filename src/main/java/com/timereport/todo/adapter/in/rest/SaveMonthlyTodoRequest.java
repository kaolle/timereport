package com.timereport.todo.adapter.in.rest;

import com.timereport.todo.domain.MonthlyTodo;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Builder;

import java.time.YearMonth;
import java.util.UUID;

@Builder
public record SaveMonthlyTodoRequest(
        @NotNull @PositiveOrZero Integer position,
        @NotNull @Size(max = 240) String text,
        @NotNull Boolean done,
        @NotNull @PositiveOrZero @Max(Integer.MAX_VALUE - 1) Integer expectedVersion,
        @NotNull UUID changeId) {
    MonthlyTodo toDomain(YearMonth month, UUID id) {
        return MonthlyTodo.builder().id(id).month(month).position(position).text(text).done(done)
                .version(expectedVersion + 1).changeId(changeId).build();
    }
}
