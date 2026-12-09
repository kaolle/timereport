package com.timereport.invoicing.adapter.in.rest;

import com.timereport.invoicing.application.port.in.InvoiceIssuance;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

@Path("/api/invoicing/amount")
@Consumes(MediaType.APPLICATION_JSON)
@Produces("application/pdf")
public class AmountInvoiceResource {
    private final InvoiceIssuance issuance;
    public AmountInvoiceResource(InvoiceIssuance issuance) { this.issuance = issuance; }

    @POST
    @Path("/pdf")
    public Response preview(@NotNull @Valid AmountInvoiceRequest request) {
        var document = issuance.previewAmount(request.customerId(), request.lines().stream().map(InvoiceAmountLineRequest::toDomain).toList());
        return Response.ok(document.pdf()).header("Content-Disposition", "inline; filename=Faktura-utkast.pdf")
                .header("Cache-Control", "no-store").build();
    }

    @POST
    @Path("/invoices")
    public Response issue(@NotNull @Valid AmountInvoiceRequest request) {
        var document = issuance.issueAmount(request.customerId(), request.lines().stream().map(InvoiceAmountLineRequest::toDomain).toList(), request.requestId());
        int number = document.invoice().invoiceNumber();
        return Response.ok(document.pdf()).header("Content-Disposition", "attachment; filename=Faktura-" + number + ".pdf")
                .header("X-Invoice-Number", number).header("Cache-Control", "no-store").build();
    }
}
