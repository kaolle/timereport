package com.timereport.invoicing.adapter.in.rest;

import com.timereport.invoicing.domain.InvoiceAmountLine;
import lombok.Builder;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;

@Builder
public record InvoiceAmountLineRequest(@NotBlank @Size(max=240) String description,
                                      @NotNull @DecimalMin("0.01") @DecimalMax("1000000") @Digits(integer=7, fraction=2) BigDecimal amount,
                                      @NotNull @DecimalMin("0") @DecimalMax("100") @Digits(integer=3, fraction=2) BigDecimal vatPercent) {
    public InvoiceAmountLine toDomain() { return new InvoiceAmountLine(description, amount, vatPercent); }
}
