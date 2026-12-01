package com.timereport.subscription.application.port.in;

import com.timereport.subscription.domain.HostedCheckout;
import com.timereport.subscription.domain.SubscriptionPlan;

import java.util.UUID;

public interface SubscriptionPurchases {
    default HostedCheckout checkout(UUID accountId, SubscriptionPlan plan) { return checkout(accountId, plan, null); }

    HostedCheckout checkout(UUID accountId, SubscriptionPlan plan, UUID expectedPriceModelId);

    String portal(UUID accountId);
}
