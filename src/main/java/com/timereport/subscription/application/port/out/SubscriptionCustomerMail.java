package com.timereport.subscription.application.port.out;

import com.timereport.subscription.domain.SubscriptionNotice;
import java.util.UUID;

public interface SubscriptionCustomerMail {
    void queue(SubscriptionNotice notice, String recipientEmail);
    void cancelPaymentProblems(UUID accountId);
}
