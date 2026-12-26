package com.timereport.subscription.adapter.in.rest;

import com.timereport.agreement.application.port.in.ProcessingAgreements;
import com.timereport.authentication.application.port.in.AccountIdentity;
import com.timereport.subscription.application.port.in.SubscriptionAccess;
import com.timereport.subscription.application.port.in.SubscriptionPurchases;
import com.timereport.subscription.application.port.in.SubscriptionPricing;
import com.timereport.subscription.application.port.in.RefreshSubscription;
import com.timereport.subscription.application.service.SubscriptionBillingUnavailable;
import com.timereport.subscription.application.service.SubscriptionPurchaseConflict;
import com.timereport.subscription.configuration.InvoicingRollout;
import com.timereport.subscription.domain.SubscriptionSnapshot;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.WebApplicationException;
import org.jboss.resteasy.reactive.ResponseHeader;

import java.time.Instant;
import java.util.UUID;

@Path("/api/subscription")
public class SubscriptionResource {
    private static final String AGREEMENT_UNPUBLISHED = "PROCESSING_AGREEMENT_UNPUBLISHED";
    private static final String AGREEMENT_REQUIRED = "PROCESSING_AGREEMENT_REQUIRED";
    private final SubscriptionAccess subscriptions;
    private final SubscriptionPurchases purchases;
    private final AccountIdentity identity;
    private final InvoicingRollout rollout;
    private final SubscriptionPricing pricing;
    private final RefreshSubscription refresh;
    private final ProcessingAgreements agreements;

    public SubscriptionResource(SubscriptionAccess subscriptions, SubscriptionPurchases purchases,
                                AccountIdentity identity, InvoicingRollout rollout, SubscriptionPricing pricing,
                                RefreshSubscription refresh, ProcessingAgreements agreements) {
        this.subscriptions = subscriptions;
        this.purchases = purchases;
        this.identity = identity;
        this.rollout = rollout;
        this.pricing = pricing;
        this.refresh = refresh;
        this.agreements = agreements;
    }

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public SubscriptionStatusResponse status() {
        var snapshot = subscriptions.status(identity.accountId());
        boolean billingAccess = rollout.canAccessSandboxBilling(snapshot);
        boolean sandboxCheckout = rollout.canStartSandboxCheckout(snapshot);
        var offers = billingAccess ? pricing.list().stream().filter(model -> model.active())
                .map(SubscriptionOfferResponse::from).toList() : java.util.List.<SubscriptionOfferResponse>of();
        var current = pricing.find(snapshot.priceModelId()).map(SubscriptionOfferResponse::from).orElse(null);
        String checkoutBlockReason = sandboxCheckout ? agreementBlockReason(snapshot.accountId()) : null;
        return SubscriptionStatusResponse.from(snapshot, Instant.now(), rollout.availableTo(snapshot),
                sandboxCheckout, rollout.blockReason(snapshot), checkoutBlockReason, billingAccess, current, offers);
    }

    @POST
    @Path("/refresh")
    @Produces(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public SubscriptionStatusResponse refresh() {
        requireRolloutAccess();
        refresh.refresh(identity.accountId());
        return status();
    }

    @POST
    @Path("/checkout")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public CheckoutResponse checkout(@NotNull @Valid CheckoutRequest request) {
        var subscription = requireRolloutAccess();
        if (!rollout.sandboxCheckoutEnabled())
            throw new SubscriptionBillingUnavailable("Abonnemangsköp är inte konfigurerade för Stripes testmiljö.");
        if (!rollout.canStartSandboxCheckout(subscription))
            throw new WebApplicationException(Response.status(Response.Status.FORBIDDEN)
                    .type(MediaType.APPLICATION_JSON).header("Cache-Control", "no-store")
                    .entity(SubscriptionBillingErrorResponse.builder().code("SANDBOX_BUYER_REQUIRED")
                            .message("Det här kontot är inte godkänt för testköp.").build()).build());
        String agreementBlockReason = agreementBlockReason(subscription.accountId());
        if (AGREEMENT_UNPUBLISHED.equals(agreementBlockReason))
            throw new SubscriptionBillingUnavailable("Biträdesavtalet är ännu inte publicerat. Abonnemangsköp är inte tillgängliga just nu.");
        if (AGREEMENT_REQUIRED.equals(agreementBlockReason))
            throw new WebApplicationException(Response.status(Response.Status.CONFLICT)
                    .type(MediaType.APPLICATION_JSON).header("Cache-Control", "no-store")
                    .entity(SubscriptionBillingErrorResponse.builder().code(AGREEMENT_REQUIRED)
                            .message("Godkänn biträdesavtalet innan du går vidare till betalning.").build()).build());
        var hosted = purchases.checkout(subscription.accountId(), request.plan(), request.expectedPriceModelId());
        return CheckoutResponse.builder().url(hosted.url()).expiresAt(hosted.expiresAt()).build();
    }

    @POST
    @Path("/portal")
    @Produces(MediaType.APPLICATION_JSON)
    @ResponseHeader(name = "Cache-Control", value = "no-store")
    public PortalResponse portal() {
        var subscription = requireRolloutAccess();
        if (!subscription.linkedBillingSubscription())
            throw new SubscriptionPurchaseConflict("Kontot har ännu inget abonnemang att hantera.");
        return PortalResponse.builder().url(purchases.portal(subscription.accountId())).build();
    }

    private String agreementBlockReason(UUID accountId) {
        if (agreements.current().isEmpty()) return AGREEMENT_UNPUBLISHED;
        return agreements.hasAcceptedCurrent(accountId) ? null : AGREEMENT_REQUIRED;
    }

    private SubscriptionSnapshot requireRolloutAccess() {
        var subscription = subscriptions.status(identity.accountId());
        if (rollout.canAccessSandboxBilling(subscription)) return subscription;
        throw new WebApplicationException(Response.status(Response.Status.FORBIDDEN)
                .type(MediaType.APPLICATION_JSON).header("Cache-Control", "no-store")
                .entity(SubscriptionBillingErrorResponse.builder().code("INVOICING_COMING_SOON")
                        .message("Fakturering kommer snart.").build()).build());
    }
}
