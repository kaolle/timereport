package com.timereport.invoicing.domain;

import lombok.Builder;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

@Builder
public record InvoiceAmountLine(String description, BigDecimal amount, BigDecimal vatPercent) {
    public InvoiceAmountLine {
        if (description == null || description.isBlank() || description.strip().length() > 240)
            throw new IllegalArgumentException("Ange en beskrivning med högst 240 tecken.");
        description = description.strip();
        Objects.requireNonNull(amount, "Belopp krävs.");
        Objects.requireNonNull(vatPercent, "Momssats krävs.");
        if (amount.signum() <= 0 || amount.compareTo(new BigDecimal("1000000")) > 0)
            throw new IllegalArgumentException("Beloppet måste vara mellan 0,01 och 1 000 000.");
        if (vatPercent.signum() < 0 || vatPercent.compareTo(new BigDecimal("100")) > 0)
            throw new IllegalArgumentException("Momssatsen måste vara mellan 0 och 100 procent.");
        try {
            amount = amount.setScale(2, RoundingMode.UNNECESSARY);
            vatPercent = vatPercent.setScale(2, RoundingMode.UNNECESSARY);
        } catch (ArithmeticException invalid) {
            throw new IllegalArgumentException("Belopp och moms får ha högst två decimaler.");
        }
    }

    public BigDecimal vatAmount() { return amount.multiply(vatPercent).divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP); }
    public BigDecimal totalAmount() { return amount.add(vatAmount()); }
}
