package com.timereport.invoicing.adapter.in.rest;

import com.timereport.authentication.AuthTestSupport;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class AmountInvoiceResourceTest {
    @Inject AuthTestSupport auth;

    @Test
    void amountInvoicesNeedNoHoursAndShareNumberingHistoryAndCustomerDeliveryDefaults() throws Exception {
        given().contentType("application/json").body("{}").post("/api/invoicing/amount/invoices").then().statusCode(401);
        var owner = auth.login();
        var other = auth.login();
        String token = owner.accessToken();
        String customer = given().auth().oauth2(token).contentType("application/json").body(Map.of(
                "customerNumber", "MANUAL-1", "name", "Telebolaget AB", "addressLine", "Kundgatan 2", "postalCode", "54321",
                "city", "Göteborg", "country", "Sverige", "invoiceEmail", "invoice@example.test",
                "customerReference", "Anna Kontakt", "contactEmail", "anna@example.test", "paymentTermsDays", 30))
                .post("/api/invoicing/customers").then().statusCode(201).extract().path("id");
        given().auth().oauth2(token).contentType("application/json").body(Map.ofEntries(
                Map.entry("sellerName", "Example AB"), Map.entry("addressLine", "Testgatan 1"), Map.entry("postalCode", "12345"),
                Map.entry("city", "Stockholm"), Map.entry("country", "Sverige"), Map.entry("currencyCode", "SEK"),
                Map.entry("email", "company@example.test"), Map.entry("paymentTermsDays", 30), Map.entry("defaultVatPercent", 25),
                Map.entry("fTaxRegistered", true))).put("/api/invoicing/profile").then().statusCode(200);
        given().auth().oauth2(token).contentType("application/json").body(Map.of("nextNumber", 1061))
                .put("/api/invoicing/invoice-numbering").then().statusCode(200);
        var payload = Map.of("customerId", customer, "lines", List.of(
                Map.of("description", "Extra kostnad vid byte av teleoperatör", "amount", 1000, "vatPercent", 25),
                Map.of("description", "Administrationskostnad", "amount", 123.45, "vatPercent", 0)));
        byte[] preview = given().auth().oauth2(token).contentType("application/json").body(payload)
                .post("/api/invoicing/amount/pdf").then().statusCode(200).contentType("application/pdf").extract().asByteArray();
        try (var pdf = Loader.loadPDF(preview)) {
            String text = new PDFTextStripper().getText(pdf);
            assertTrue(text.contains("UTKAST"));
            assertTrue(text.contains("Anna Kontakt"));
            assertTrue(text.contains("Extra kostnad vid byte av teleoperatör"));
            assertTrue(text.replace('\u00a0', ' ').contains("1 373,45"));
            assertFalse(text.contains("TIMMAR"));
            assertFalse(text.contains("TIMPRIS"));
            assertFalse(text.contains("Konsulttjänster"));
            Path directory = Path.of("target", "pdf-review");
            Files.createDirectories(directory);
            Files.write(directory.resolve("amount-invoice.pdf"), preview);
            ImageIO.write(new PDFRenderer(pdf).renderImageWithDPI(0, 110), "png", directory.resolve("amount-invoice.png").toFile());
        }
        given().auth().oauth2(token).get("/api/invoicing/invoice-numbering").then().body("nextNumber", equalTo(1061));
        for (int number : List.of(1061, 1062)) {
            var request = new java.util.HashMap<String, Object>(payload);
            request.put("requestId", java.util.UUID.randomUUID());
            for (int retry = 0; retry < 2; retry++) given().auth().oauth2(token).contentType("application/json").body(request)
                    .post("/api/invoicing/amount/invoices").then().statusCode(200).header("X-Invoice-Number", String.valueOf(number));
            request.put("lines", List.of(Map.of("description", "Ändrat", "amount", 1, "vatPercent", 25)));
            given().auth().oauth2(token).contentType("application/json").body(request)
                    .post("/api/invoicing/amount/invoices").then().statusCode(409);
        }
        given().auth().oauth2(token).get("/api/invoicing/invoices").then().statusCode(200).body("size()", equalTo(2));
        given().auth().oauth2(token).get("/api/invoicing/invoices/1061/delivery-defaults").then().statusCode(200)
                .body("cc", contains("anna@example.test"), "bcc", contains("company@example.test"));
        given().auth().oauth2(other.accessToken()).get("/api/invoicing/invoices/1061/pdf").then().statusCode(404);
        given().auth().oauth2(other.accessToken()).contentType("application/json").body(payload)
                .post("/api/invoicing/amount/pdf").then().statusCode(anyOf(is(400), is(409)));
        given().auth().oauth2(token).contentType("application/json").body(Map.of("customerId", customer, "lines", List.of()))
                .post("/api/invoicing/amount/invoices").then().statusCode(400);
        given().auth().oauth2(token).contentType("application/json").body(Map.of("customerId", customer, "lines", List.of(
                Map.of("description", "Fel belopp", "amount", -1, "vatPercent", 25))))
                .post("/api/invoicing/amount/pdf").then().statusCode(400);
        given().auth().oauth2(token).get("/api/invoicing/invoice-numbering").then().body("nextNumber", equalTo(1063));
        given().auth().oauth2(token).get("/api/time-entries?from=2020-01-01&to=2030-01-01").then().statusCode(200).body("size()", equalTo(0));
    }
}
