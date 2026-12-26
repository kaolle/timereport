package com.timereport.subscription.adapter.in.rest;

import com.timereport.subscription.domain.SubscriptionPlan;
import com.timereport.subscription.domain.SubscriptionSnapshot;
import com.timereport.subscription.domain.SubscriptionState;
import lombok.Builder;

import java.time.Instant;
import java.util.List;

@Builder
public record SubscriptionStatusResponse(SubscriptionPlan plan, SubscriptionState status, Instant paidUntil,
                                         Instant graceUntil, boolean cancelAtPeriodEnd, boolean ownerAccess,
                                         boolean entitled, boolean invoicingAvailable, boolean sandboxCheckoutAvailable,
                                         String invoicingBlockReason, String checkoutBlockReason, Instant nextBillingAt, boolean portalAvailable,
                                         SubscriptionOfferResponse currentPrice, List<SubscriptionOfferResponse> offers) {
    public SubscriptionStatusResponse {
        offers = offers == null ? List.of() : List.copyOf(offers);
    }
    public static SubscriptionStatusResponse from(SubscriptionSnapshot snapshot, Instant now,
                                                  boolean invoicingAvailable, boolean sandboxCheckoutAvailable,
                                                  String invoicingBlockReason, String checkoutBlockReason, boolean billingAccess,
                                                  SubscriptionOfferResponse currentPrice,
                                                  List<SubscriptionOfferResponse> offers) {
        return SubscriptionStatusResponse.builder().plan(snapshot.plan()).status(snapshot.state())
                .paidUntil(snapshot.paidUntil()).graceUntil(snapshot.graceUntil())
                .cancelAtPeriodEnd(snapshot.cancelAtPeriodEnd()).ownerAccess(snapshot.ownerAccess())
                .entitled(snapshot.canInvoiceAt(now)).invoicingAvailable(invoicingAvailable)
                .sandboxCheckoutAvailable(sandboxCheckoutAvailable).invoicingBlockReason(invoicingBlockReason)
                .checkoutBlockReason(checkoutBlockReason)
                .nextBillingAt(snapshot.state() == SubscriptionState.ACTIVE && !snapshot.cancelAtPeriodEnd()
                        ? snapshot.periodEnd() : null)
                .portalAvailable(billingAccess && snapshot.linkedBillingSubscription()).currentPrice(currentPrice).offers(offers).build();
    }
}
