package com.timereport.agreement.adapter.in.rest;

import com.timereport.authentication.AuthTestSupport;
import io.restassured.response.ValidatableResponse;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import javax.sql.DataSource;
import java.sql.SQLException;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

@QuarkusTest
@TestProfile(ProcessingAgreementResourceTest.AgreementProfile.class)
class ProcessingAgreementResourceTest {
    private static final String PATH = "/api/processing-agreement";
    private static final String TERMS = "Personuppgiftsbiträdesavtal för testföretaget. Behandling enligt dokumenterade instruktioner.";
    private static final UUID BUYER = UUID.fromString("baacefc5-63fa-4fdb-bdbe-c76fb5315c73");
    private static final UUID OWNER_BUYER = UUID.fromString("c506a449-897a-40c3-8aed-dd001cc71b01");

    public static class AgreementProfile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("processing-agreement.version", "test-1", "processing-agreement.text", TERMS,
                    "subscription.checkout-enabled", "true", "subscription.invoicing-owner-only", "false",
                    "subscription.sandbox-buyer-account-ids", BUYER + "," + OWNER_BUYER,
                    "subscription.stripe.secret-key", "");
        }
    }

    @Inject AuthTestSupport auth;
    @Inject DataSource dataSource;

    @Test
    void acceptsTheViewedVersionOnceAndRestrictsTheArchivedCopyToTheAccount() {
        var buyer = auth.loginVerifiedAccount(BUYER);
        var other = auth.login();
        var token = buyer.accessToken();
        given().get(PATH).then().statusCode(401);
        String digest = given().auth().oauth2(token).get(PATH).then().statusCode(200)
                .header("Cache-Control", equalTo("no-store"))
                .body("current.version", equalTo("test-1"), "current.text", equalTo(TERMS))
                .extract().path("current.digest");
        checkout(token).statusCode(409).body("code", equalTo("PROCESSING_AGREEMENT_REQUIRED"));
        given().auth().oauth2(token).get("/api/subscription").then().statusCode(200)
                .body("checkoutBlockReason", equalTo("PROCESSING_AGREEMENT_REQUIRED"));

        accept(token, "0".repeat(64), true).statusCode(409);
        accept(token, digest, false).statusCode(400);
        String receipt = accept(token, digest, true).statusCode(200).body("companyName", equalTo("Testföretaget AB"))
                .extract().path("id");
        accept(token, digest, true).statusCode(200).body("id", equalTo(receipt));
        given().auth().oauth2(token).get("/api/subscription").then().statusCode(200)
                .body("checkoutBlockReason", nullValue());
        given().auth().oauth2(token).get(PATH).then().statusCode(200).body("acceptances.size()", equalTo(1));
        given().auth().oauth2(token).get(PATH + "/" + receipt + "/copy").then().statusCode(200)
                .header("Content-Disposition", containsString("attachment"))
                .body(containsString(TERMS), containsString("Kontakt Test"));
        given().auth().oauth2(other.accessToken()).get(PATH + "/" + receipt + "/copy").then().statusCode(404);
        accept(other.accessToken(), digest, true).statusCode(200);
        checkout(other.accessToken()).statusCode(403).body("code", equalTo("SANDBOX_BUYER_REQUIRED"));

        // The profile has no Stripe key. Reaching the adapter means both gates passed.
        checkout(token).statusCode(503).body("code", equalTo("BILLING_UNAVAILABLE"));
    }

    @Test
    void ownerMustAcceptTheAgreementToStartACheckout() throws SQLException {
        var owner = auth.loginVerifiedAccount(OWNER_BUYER);
        grantOwner(OWNER_BUYER);
        given().auth().oauth2(owner.accessToken()).get("/api/subscription").then().statusCode(200)
                .body("ownerAccess", equalTo(true), "invoicingAvailable", equalTo(true),
                        "sandboxCheckoutAvailable", equalTo(true));
        checkout(owner.accessToken()).statusCode(409).body("code", equalTo("PROCESSING_AGREEMENT_REQUIRED"));
    }

    @Test
    void unlistedOwnerCanInvoiceAndCannotStartSandboxCheckout() throws SQLException {
        var owner = auth.login();
        grantOwner(UUID.fromString(owner.accountId()));
        given().auth().oauth2(owner.accessToken()).get("/api/subscription").then().statusCode(200)
                .body("ownerAccess", equalTo(true), "invoicingAvailable", equalTo(true),
                        "sandboxCheckoutAvailable", equalTo(false));
        checkout(owner.accessToken()).statusCode(403).body("code", equalTo("SANDBOX_BUYER_REQUIRED"));
    }

    private void grantOwner(UUID accountId) throws SQLException {
        try (var connection = dataSource.getConnection(); var statement = connection.prepareStatement("""
                INSERT INTO subscription_access_grants (id, account_id, kind, granted_by, reason)
                VALUES (?, ?, 'OWNER', 'test', 'processing agreement test')
                """)) {
            statement.setObject(1, UUID.randomUUID());
            statement.setObject(2, accountId);
            statement.executeUpdate();
        }
    }

    private ValidatableResponse accept(String token, String digest, boolean authorized) {
        return given().auth().oauth2(token).contentType("application/json")
                .body(Map.of("version", "test-1", "digest", digest, "subprocessorVersion", "2026-12-26", "companyName", "Testföretaget AB",
                        "organizationNumber", "556000-0000", "representativeName", "Kontakt Test", "authorized", authorized))
                .post(PATH).then();
    }

    private ValidatableResponse checkout(String token) {
        return given().auth().oauth2(token).contentType("application/json").body(Map.of("plan", "MONTHLY"))
                .post("/api/subscription/checkout").then();
    }
}
