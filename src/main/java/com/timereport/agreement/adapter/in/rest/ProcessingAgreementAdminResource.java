package com.timereport.agreement.adapter.in.rest;

import com.timereport.agreement.application.port.in.ProcessingAgreements;
import com.timereport.agreement.domain.AgreementTerms;
import com.timereport.authentication.application.port.in.AccountAuthorization;
import com.timereport.authentication.application.port.in.AccountIdentity;
import com.timereport.timeentry.adapter.in.rest.ErrorResponse;
import jakarta.annotation.security.RolesAllowed;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.ResponseHeader;

import java.util.Optional;

@Path("/api/admin/processing-agreement")
@RolesAllowed("admin")
@Produces(MediaType.APPLICATION_JSON)
public class ProcessingAgreementAdminResource {
    private final ProcessingAgreements agreements;
    private final AccountAuthorization authorization;
    private final AccountIdentity identity;

    public ProcessingAgreementAdminResource(ProcessingAgreements agreements, AccountAuthorization authorization, AccountIdentity identity) {
        this.agreements = agreements;
        this.authorization = authorization;
        this.identity = identity;
    }

    @GET
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public AgreementEditorResponse editor() {
        authorization.requireAdmin();
        return agreements.current().map(terms -> AgreementEditorResponse.builder()
                .currentVersion(terms.version()).text(terms.text()).build())
                .orElseThrow();
    }

    @GET
    @Path("/subprocessors")
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public AgreementEditorResponse subprocessors() {
        authorization.requireAdmin();
        var list = agreements.subprocessors();
        return AgreementEditorResponse.builder().currentVersion(list.version()).text(list.text()).build();
    }

    @POST
    @Path("/subprocessors")
    @Consumes(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public Response publishSubprocessors(@NotNull PublishAgreementRequest request) {
        authorization.requireAdmin();
        return publicationResponse(agreements.publishSubprocessors(request.version(), request.text(), identity.accountId()));
    }

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public Response publish(@NotNull PublishAgreementRequest request) {
        authorization.requireAdmin();
        return publicationResponse(agreements.publish(request.version(), request.text(), identity.accountId()));
    }

    private Response publicationResponse(Optional<AgreementTerms> publication) {
        return publication
                .map(terms -> Response.status(Response.Status.CREATED).entity(AgreementTermsResponse.from(terms)).build())
                .orElseGet(() -> Response.status(Response.Status.CONFLICT).entity(ErrorResponse.builder()
                        .code("VERSION_IN_USE").message("Versionen används redan. Ange ett nytt versionsnamn.").build()).build());
    }
}
