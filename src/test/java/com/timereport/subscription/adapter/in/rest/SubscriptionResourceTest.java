package com.timereport.subscription.adapter.in.rest;

import com.timereport.authentication.AuthTestSupport;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;

@QuarkusTest
@TestProfile(SubscriptionResourceTest.SandboxProfile.class)
class SubscriptionResourceTest {
    private static final UUID BUYER = UUID.fromString("6d5f17da-c1db-4c5f-9f4f-32401945902f");

    public static class SandboxProfile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("subscription.checkout-enabled", "true",
                    "subscription.invoicing-owner-only", "false",
                    "subscription.sandbox-buyer-account-ids", BUYER.toString());
        }
    }

    @Inject AuthTestSupport auth;

    @Test
    void sandboxCheckoutRequiresAnAllowedAccountAndAcceptedTerms() {
        given().get("/api/subscription").then().statusCode(401);
        given().post("/api/subscription/refresh").then().statusCode(401);
        given().contentType(ContentType.JSON).body(Map.of("plan", "MONTHLY"))
                .post("/api/subscription/checkout").then().statusCode(401);
        given().post("/api/subscription/portal").then().statusCode(401);
        String token = auth.login().accessToken();
        given().auth().oauth2(token).post("/api/subscription/refresh").then().statusCode(200)
                .header("Cache-Control", "no-store").body("status", equalTo("NONE"));
        given().auth().oauth2(token).get("/api/subscription").then().statusCode(200)
                .header("Cache-Control", "no-store")
                .body("status", equalTo("NONE"), "ownerAccess", equalTo(false),
                        "entitled", equalTo(false), "invoicingAvailable", equalTo(true),
                        "sandboxCheckoutAvailable", equalTo(false));
        given().auth().oauth2(token).contentType(ContentType.JSON).body(Map.of("plan", "MONTHLY"))
                .post("/api/subscription/checkout").then().statusCode(403)
                .body("code", equalTo("SANDBOX_BUYER_REQUIRED"));
        String buyer = auth.loginVerifiedAccount(BUYER).accessToken();
        given().auth().oauth2(buyer).get("/api/subscription").then().statusCode(200)
                .body("sandboxCheckoutAvailable", equalTo(true),
                        "checkoutBlockReason", equalTo("PROCESSING_AGREEMENT_REQUIRED"));
        given().auth().oauth2(buyer).contentType(ContentType.JSON).body(Map.of("plan", "MONTHLY"))
                .post("/api/subscription/checkout").then().statusCode(409)
                .header("Cache-Control", "no-store")
                .body("code", equalTo("PROCESSING_AGREEMENT_REQUIRED"),
                        "message", equalTo("Godkänn biträdesavtalet innan du går vidare till betalning."));
        given().auth().oauth2(buyer).contentType(ContentType.JSON).body(Map.of("plan", "YEARLY"))
                .post("/api/subscription/checkout").then().statusCode(409)
                .body("code", equalTo("PROCESSING_AGREEMENT_REQUIRED"));
        given().auth().oauth2(token).post("/api/subscription/portal").then().statusCode(409)
                .header("Cache-Control", "no-store").body("code", equalTo("SUBSCRIPTION_CONFLICT"));
        given().auth().oauth2(token).contentType(ContentType.JSON).body(Map.of("plan", "UNLISTED"))
                .post("/api/subscription/checkout").then().statusCode(400);
        given().auth().oauth2(token).contentType(ContentType.JSON).body(Map.of())
                .post("/api/subscription/checkout").then().statusCode(400);
    }
}
