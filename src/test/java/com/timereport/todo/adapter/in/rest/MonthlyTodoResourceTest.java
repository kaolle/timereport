package com.timereport.todo.adapter.in.rest;

import com.timereport.authentication.AuthTestSupport;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;

@QuarkusTest
class MonthlyTodoResourceTest {
    private static final String MONTH = "/api/todos/2026-12";

    @Inject
    AuthTestSupport auth;

    @Test
    void tasksAreAccountScopedAndVersionedAcrossUpdatesAndDeletes() {
        given().get(MONTH).then().statusCode(401);
        var owner = auth.login();
        var other = auth.login();
        UUID id = UUID.randomUUID();
        String path = MONTH + "/" + id;
        var create = change(0, "Granska fakturor", false);

        given().auth().oauth2(owner.accessToken()).get("/api/todos/2026-13").then().statusCode(400);
        for (int attempt = 0; attempt < 2; attempt++) {
            given().auth().oauth2(owner.accessToken()).contentType("application/json").body(create)
                    .put(path).then().statusCode(200).body("version", equalTo(1));
        }
        given().auth().oauth2(other.accessToken()).get(MONTH).then().statusCode(200).body("$", hasSize(0));
        given().auth().oauth2(other.accessToken()).contentType("application/json").body(change(1, "Ändra", true))
                .put(path).then().statusCode(409);
        given().auth().oauth2(owner.accessToken()).get("/api/todos/2027-01").then().statusCode(200).body("$", hasSize(0));
        given().auth().oauth2(owner.accessToken()).contentType("application/json").body(change(1, "Granska fakturor", true))
                .put(path).then().statusCode(200).body("version", equalTo(2)).body("done", equalTo(true));
        given().auth().oauth2(owner.accessToken()).contentType("application/json").body(change(1, "Inaktuell ändring", false))
                .put(path).then().statusCode(409).body("text", equalTo("Granska fakturor")).body("version", equalTo(2));

        var delete = change(2, "", false);
        given().auth().oauth2(owner.accessToken()).contentType("application/json").body(delete)
                .put(path).then().statusCode(200).body("version", equalTo(3)).body("text", equalTo(""));
        given().auth().oauth2(owner.accessToken()).contentType("application/json").body(delete)
                .put(path).then().statusCode(200).body("version", equalTo(3));
        given().auth().oauth2(owner.accessToken()).get(MONTH).then().statusCode(200).body("$", hasSize(0));
        given().auth().oauth2(owner.accessToken()).contentType("application/json").body(change(2, "Gammal uppgift", true))
                .put(path).then().statusCode(409).body("text", equalTo(""));
    }

    private SaveMonthlyTodoRequest change(int expected, String text, boolean done) {
        return SaveMonthlyTodoRequest.builder().expectedVersion(expected).position(0).text(text)
                .done(done).changeId(UUID.randomUUID()).build();
    }
}
