package com.timereport.subscription.adapter.in.rest;

import com.timereport.subscription.domain.SubscriptionPlan;
import com.timereport.subscription.domain.SubscriptionPriceModel;
import lombok.Builder;
import java.math.BigDecimal;
import java.util.UUID;

/** Public purchase information; never exposes Stripe references or administrator details. */
@Builder
public record SubscriptionOfferResponse(UUID id, String name, SubscriptionPlan plan, BigDecimal amount,
                                        BigDecimal vatPercent, boolean vatInclusive, BigDecimal totalIncludingVat) {
    public static SubscriptionOfferResponse from(SubscriptionPriceModel model) {
        return new SubscriptionOfferResponse(model.id(), model.name(), model.plan(), model.amount(),
                model.vatPercent(), model.vatInclusive(), model.totalIncludingVat());
    }
}
