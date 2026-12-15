package com.timereport.todo.adapter.in.rest;

import com.timereport.todo.application.port.in.MonthlyTodos;
import com.timereport.todo.application.service.MonthlyTodoConflict;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.UUID;

@Path("/api/todos/{month}")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class MonthlyTodoResource {
    private final MonthlyTodos todos;

    public MonthlyTodoResource(MonthlyTodos todos) {
        this.todos = todos;
    }

    @GET
    public Response list(@PathParam("month") String month) {
        return Response.ok(todos.list(parse(month)).stream().map(MonthlyTodoResponse::from).toList())
                .header("Cache-Control", "no-store").build();
    }

    @PUT
    @Path("/{id}")
    public Response save(@PathParam("month") String month, @PathParam("id") UUID id,
                         @NotNull @Valid SaveMonthlyTodoRequest request) {
        try {
            var saved = todos.save(request.toDomain(parse(month), id));
            return Response.ok(MonthlyTodoResponse.from(saved)).build();
        } catch (MonthlyTodoConflict conflict) {
            var response = Response.status(Response.Status.CONFLICT);
            if (conflict.current() != null) response.entity(MonthlyTodoResponse.from(conflict.current()));
            return response.build();
        }
    }

    private static YearMonth parse(String value) {
        if (value.matches("[0-9]{4}-[0-9]{2}")) {
            try {
                var month = YearMonth.parse(value);
                if (month.getYear() > 0) return month;
            } catch (DateTimeParseException ignored) {
                // Return the same validation message for invalid month numbers.
            }
        }
        throw new IllegalArgumentException("Välj en giltig månad.");
    }
}
