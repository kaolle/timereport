package com.timereport.agreement.adapter.in.rest;

import com.timereport.agreement.application.port.in.ProcessingAgreements;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import org.jboss.resteasy.reactive.ResponseHeader;

@Path("/api")
@Produces("text/plain;charset=UTF-8")
public class PublicTermsResource {
    private final ProcessingAgreements agreements;

    public PublicTermsResource(ProcessingAgreements agreements) {
        this.agreements = agreements;
    }

    @GET
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    @Path("/terms")
    public String terms() {
        var current = agreements.current().orElseThrow();
        return "Tidrapporten – version " + current.version() + "\n\n" + current.text();
    }

    @GET
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    @Path("/subprocessors")
    public String subprocessors() {
        var list = agreements.subprocessors();
        return "Tidrapportens underbiträden – version " + list.version()
                + "\n\nUnderbiträde | Uppdrag | Behandlingsplats\n" + list.text();
    }
}
