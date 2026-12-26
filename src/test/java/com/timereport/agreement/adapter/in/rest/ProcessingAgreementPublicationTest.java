package com.timereport.agreement.adapter.in.rest;

import com.timereport.authentication.AuthTestSupport;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import javax.sql.DataSource;
import java.sql.SQLException;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;

@QuarkusTest
class ProcessingAgreementPublicationTest {
    private static final String ADMIN = "/api/admin/processing-agreement";
    private static final String CUSTOMER = "/api/processing-agreement";
    @Inject AuthTestSupport auth;
    @Inject DataSource db;

    @Test
    void administratorPublishesTheTemplateAndSubsequentVersionsPreserveAcceptedCopies() throws SQLException {
        var user = auth.login();
        var actor = UUID.fromString(user.accountId());
        var buyer = auth.login();
        String terms = "Första avtalstexten för test.";
        try {
            given().get(ADMIN).then().statusCode(401);
            given().get(CUSTOMER + "/notice").then().statusCode(401);
            publish(user.accessToken(), "first", terms).statusCode(403);
            execute("INSERT INTO account_roles(account_id, role) VALUES (?, 'admin')", actor);
            var admin = auth.login(user.email(), AuthTestSupport.PASSWORD).accessToken();
            given().auth().oauth2(admin).get(ADMIN).then().statusCode(200)
                    .body("currentVersion", equalTo("2026-12-26"),
                            "text", containsString("Allmänna villkor"), "text", containsString("Dataskyddspolicy"),
                            "text", containsString("Personuppgiftsbiträdesavtal"), "text", not(containsString("⟦")));
            given().get("/api/terms").then().statusCode(200).body(containsString("2026-12-26"));
            given().get("/api/subprocessors").then().statusCode(200).body(containsString("Neon"));
            given().auth().oauth2(user.accessToken()).get(ADMIN + "/subprocessors").then().statusCode(403);
            publish(admin, "first", "Utkast för granskning").statusCode(400);
            publish(admin, "first", "# Avtal\nFyll i ⟦kontakt⟧").statusCode(400)
                    .body("message", containsString("rad 2"));
            var digest = publish(admin, "first", terms).statusCode(201).extract().<String>path("digest");
            var acceptance = Map.of("version", "first", "digest", digest, "companyName", "Kunden AB",
                    "organizationNumber", "556000-0000", "representativeName", "Anna", "authorized", true,
                    "subprocessorVersion", "2026-12-26");
            var receipt = given().auth().oauth2(buyer.accessToken()).contentType("application/json").body(acceptance)
                    .post(CUSTOMER).then().statusCode(200).extract().<String>path("id");
            given().auth().oauth2(admin).contentType("application/json")
                    .body(Map.of("version", "list-2", "text", "Ny förteckning"))
                    .post(ADMIN + "/subprocessors").then().statusCode(201);
            given().get("/api/subprocessors").then().statusCode(200).body(containsString("Ny förteckning"));
            given().auth().oauth2(buyer.accessToken()).get(CUSTOMER + "/notice").then().statusCode(200)
                    .body("pendingVersion", nullValue());
            given().auth().oauth2(buyer.accessToken()).get(CUSTOMER).then().statusCode(200)
                    .body("current.version", equalTo("first"), "subprocessors.version", equalTo("list-2"),
                            "acceptances[0].digest", equalTo(digest));
            given().auth().oauth2(user.accessToken()).contentType("application/json").body(acceptance)
                    .post(CUSTOMER).then().statusCode(409);
            publish(admin, "first", "Ny text").statusCode(409);
            publish(admin, "second", "Andra avtalstexten.").statusCode(201);
            given().auth().oauth2(buyer.accessToken()).get(CUSTOMER + "/notice").then().statusCode(200)
                    .header("Cache-Control", equalTo("no-store")).body("pendingVersion", equalTo("second"));
            given().auth().oauth2(user.accessToken()).get(CUSTOMER + "/notice").then().statusCode(200)
                    .body("pendingVersion", nullValue());
            given().auth().oauth2(admin).get(ADMIN).then().statusCode(200).body("currentVersion", equalTo("second"));
            given().auth().oauth2(buyer.accessToken()).get(CUSTOMER).then().statusCode(200).body("current.version", equalTo("second"));
            given().auth().oauth2(buyer.accessToken()).contentType("application/json").body(acceptance)
                    .post(CUSTOMER).then().statusCode(409);
            given().auth().oauth2(buyer.accessToken()).get(CUSTOMER + "/" + receipt + "/copy")
                    .then().statusCode(200).body(containsString(terms), containsString("Neon"), not(containsString("Ny förteckning")));
            execute("DELETE FROM account_roles WHERE account_id=?", actor);
            publish(admin, "third", terms).statusCode(403);
        } finally {
            execute("DELETE FROM subprocessor_publications WHERE published_by=?", actor);
            execute("DELETE FROM processing_agreement_publications WHERE published_by=?", actor);
            execute("DELETE FROM account_roles WHERE account_id=?", actor);
        }
    }

    private ValidatableResponse publish(String token, String version, String text) {
        return given().auth().oauth2(token).contentType("application/json").body(Map.of("version", version, "text", text))
                .post(ADMIN).then();
    }

    private void execute(String sql, UUID actor) throws SQLException {
        try (var connection = db.getConnection(); var query = connection.prepareStatement(sql)) {
            query.setObject(1, actor);
            query.executeUpdate();
        }
    }
}
