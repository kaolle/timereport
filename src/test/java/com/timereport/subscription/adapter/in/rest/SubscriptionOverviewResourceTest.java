package com.timereport.subscription.adapter.in.rest;

import com.timereport.authentication.AuthTestSupport;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import javax.sql.DataSource;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
class SubscriptionOverviewResourceTest {
    @Inject AuthTestSupport auth;
    @Inject DataSource dataSource;

    @Test
    void currentPriceIsAccountScopedAndHistoricalWhileOffersUseTheSelectedCatalogPrice() throws SQLException {
        var buyer = auth.login();
        var other = auth.login();
        UUID account = UUID.fromString(buyer.accountId());
        UUID old = UUID.randomUUID(), selected = UUID.randomUUID();
        String sub = "sub_" + UUID.randomUUID();
        Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS), end = now.plus(30, ChronoUnit.DAYS);
        try {
            for (UUID model : java.util.List.of(old, selected)) execute("INSERT INTO subscription_price_models "
                    + "(id,name,plan,amount,vat_percent,vat_inclusive,state,stripe_product_id,stripe_price_id,stripe_tax_rate_id,created_by,created_at) "
                    + "VALUES (?,'Test','MONTHLY',?,25,false,'READY',?,?,?,?,CURRENT_TIMESTAMP)", model, model.equals(old) ? 40 : 49,
                    "prod_" + model, "price_" + model, "txr_" + model, account);
            execute("UPDATE subscription_price_selections SET price_model_id=? WHERE plan='MONTHLY'", selected);
            execute("INSERT INTO subscription_accounts(account_id,stripe_customer_id) VALUES (?,?)", account, "cus_" + account);
            given().auth().oauth2(buyer.accessToken()).get("/api/subscription").then().statusCode(200)
                    .body("portalAvailable", equalTo(false), "status", equalTo("NONE"));
            given().auth().oauth2(buyer.accessToken()).post("/api/subscription/portal").then().statusCode(409)
                    .body("code", equalTo("SUBSCRIPTION_CONFLICT"));
            execute("INSERT INTO subscription_agreements(id,account_id,stripe_subscription_id,plan,status,price_model_id,period_start,period_end) "
                    + "VALUES (?,?,?,'MONTHLY','ACTIVE',?,?,?)", UUID.randomUUID(), account, sub, old, now, end);
            execute("INSERT INTO subscription_paid_periods(id,account_id,stripe_invoice_id,stripe_subscription_id,period_start,period_end) "
                    + "VALUES (?,?,?,?,?,?)", UUID.randomUUID(), account, "in_" + account, sub, now, end);
            given().auth().oauth2(buyer.accessToken()).get("/api/subscription").then().statusCode(200)
                    .header("Cache-Control", "no-store").body("currentPrice.id", equalTo(old.toString()),
                            "currentPrice.totalIncludingVat", equalTo(50f), "portalAvailable", equalTo(true),
                            "nextBillingAt", equalTo(end.toString()), "offers[0].id", equalTo(selected.toString()),
                            "offers[0].totalIncludingVat", equalTo(61.25f), "offers[0].stripePriceId", nullValue(),
                            "offers[0].createdBy", nullValue());
            given().auth().oauth2(buyer.accessToken()).post("/api/subscription/portal").then().statusCode(503)
                    .body("code", equalTo("BILLING_UNAVAILABLE"));
            given().auth().oauth2(other.accessToken()).get("/api/subscription").then().statusCode(200)
                    .body("currentPrice", nullValue(), "portalAvailable", equalTo(false), "paidUntil", nullValue());
            execute("UPDATE subscription_agreements SET cancel_at_period_end=true WHERE account_id=?", account);
            given().auth().oauth2(buyer.accessToken()).get("/api/subscription").then().statusCode(200)
                    .body("nextBillingAt", nullValue(), "paidUntil", equalTo(end.toString()), "entitled", equalTo(true));
        } finally {
            execute("DELETE FROM subscription_paid_periods WHERE account_id=?", account);
            execute("DELETE FROM subscription_agreements WHERE account_id=?", account);
            execute("DELETE FROM subscription_accounts WHERE account_id=?", account);
            execute("UPDATE subscription_price_selections SET price_model_id=NULL WHERE price_model_id=?", selected);
            execute("DELETE FROM subscription_price_models WHERE created_by=?", account);
        }
    }

    private void execute(String sql, Object... values) throws SQLException {
        try (var connection = dataSource.getConnection(); var statement = connection.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) statement.setObject(i + 1,
                    values[i] instanceof Instant instant ? Timestamp.from(instant) : values[i]);
            statement.executeUpdate();
        }
    }
}
