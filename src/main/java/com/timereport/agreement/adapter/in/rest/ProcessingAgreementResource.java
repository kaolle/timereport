package com.timereport.agreement.adapter.in.rest;

import com.timereport.agreement.application.port.in.ProcessingAgreements;
import com.timereport.authentication.application.port.in.AccountIdentity;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.ResponseHeader;

import java.util.UUID;

@Path("/api/processing-agreement")
public class ProcessingAgreementResource {
    private final ProcessingAgreements agreements;
    private final AccountIdentity identity;

    public ProcessingAgreementResource(ProcessingAgreements agreements, AccountIdentity identity) {
        this.agreements = agreements;
        this.identity = identity;
    }

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public ProcessingAgreementResponse status() {
        var current = agreements.current().map(AgreementTermsResponse::from).orElse(null);
        var acceptances = agreements.history(identity.accountId()).stream().map(AgreementAcceptanceResponse::from).toList();
        return ProcessingAgreementResponse.builder().current(current)
                .subprocessors(AgreementTermsResponse.from(agreements.subprocessors())).acceptances(acceptances).build();
    }

    @GET
    @Path("/notice")
    @Produces(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public AgreementNoticeResponse notice() {
        return AgreementNoticeResponse.builder()
                .pendingVersion(agreements.pendingUpdate(identity.accountId()).orElse(null)).build();
    }

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public Response accept(@NotNull @Valid AcceptAgreementRequest request) {
        return agreements.accept(identity.accountId(), request.version(), request.digest(), request.companyName(),
                        request.organizationNumber(), request.representativeName(), request.subprocessorVersion())
                .map(acceptance -> Response.ok(AgreementAcceptanceResponse.from(acceptance)).build())
                .orElseGet(() -> Response.status(Response.Status.CONFLICT).build());
    }

    @GET
    @Path("/{id}/copy")
    @Produces("text/plain;charset=UTF-8")
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public Response download(@PathParam("id") UUID id) {
        var accepted = agreements.find(identity.accountId(), id).orElseThrow(NotFoundException::new);
        String confirmation = """
                Godkänt avtal för Tidrapporten
                Godkännande-ID %s
                Avtalsversion %s
                Företag %s
                Organisationsnummer %s
                Företrädare %s
                Konto %s
                Godkänt %s
                Företrädaren bekräftade behörighet att ingå avtalet för företaget.

                """.formatted(accepted.id(), accepted.terms().version(), accepted.companyName(), accepted.organizationNumber(),
                accepted.representativeName(), accepted.accountEmail(), accepted.acceptedAt());
        String list = accepted.subprocessorVersion() == null ? "" :
                "\n\nUnderbiträden vid godkännandet, version " + accepted.subprocessorVersion() + "\n" + accepted.subprocessorText();
        return Response.ok(confirmation + accepted.terms().text() + list, "text/plain;charset=UTF-8")
                .header("Content-Disposition", "attachment; filename=Tidrapporten-avtal.txt").build();
    }
}
