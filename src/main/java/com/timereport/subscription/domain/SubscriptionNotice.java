package com.timereport.subscription.domain;

import lombok.Builder;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Builder
public record SubscriptionNotice(UUID id, UUID accountId, String subscriptionId, Kind kind,
                                 SubscriptionPlan plan, Instant accessUntil, Instant graceUntil) {
    public enum Kind { CANCELLATION, PAYMENT_PROBLEM, ENDED_UNPAID }
    public SubscriptionNotice {
        Objects.requireNonNull(id);
        Objects.requireNonNull(accountId);
        Objects.requireNonNull(subscriptionId);
        Objects.requireNonNull(kind);
        Objects.requireNonNull(plan);
    }
}
