package com.timereport.invoicing.adapter.in.rest;

import lombok.Builder;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;

@Builder
public record AmountInvoiceRequest(@NotNull UUID customerId, @NotNull @Size(min=1, max=100) List<@NotNull @Valid InvoiceAmountLineRequest> lines, UUID requestId) {
    public AmountInvoiceRequest {
        if (lines != null && lines.stream().anyMatch(java.util.Objects::isNull))
            throw new IllegalArgumentException("Fakturarader får inte vara tomma.");
        lines = lines == null ? List.of() : List.copyOf(lines);
    }
}
