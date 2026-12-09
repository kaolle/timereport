package com.timereport.invoicing.domain;

import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import static org.junit.jupiter.api.Assertions.*;

class InvoiceAmountLineTest {
    @Test
    void vatRoundsPerLineAndZeroVatIsSupportedWithoutCreatingHours() {
        var line = new InvoiceAmountLine("  Avgift  ", new BigDecimal("0.03"), new BigDecimal("25"));
        assertEquals("Avgift", line.description());
        assertEquals(new BigDecimal("0.01"), line.vatAmount());
        assertEquals(new BigDecimal("0.04"), line.totalAmount());
        assertEquals(new BigDecimal("123.45"), new InvoiceAmountLine("Avgift", new BigDecimal("123.45"), BigDecimal.ZERO).totalAmount());
    }

    @Test
    void invalidAmountsDescriptionsAndVatAreRejectedInTheDomain() {
        for (String amount : new String[]{"0", "-1", "0.001", "1000001"})
            assertThrows(IllegalArgumentException.class, () -> new InvoiceAmountLine("Avgift", new BigDecimal(amount), BigDecimal.ZERO));
        assertThrows(IllegalArgumentException.class, () -> new InvoiceAmountLine(" ", BigDecimal.ONE, BigDecimal.ZERO));
        assertThrows(IllegalArgumentException.class, () -> new InvoiceAmountLine("Avgift", BigDecimal.ONE, new BigDecimal("101")));
    }
}
