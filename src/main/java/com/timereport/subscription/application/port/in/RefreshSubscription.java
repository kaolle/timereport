package com.timereport.subscription.application.port.in;

import java.util.UUID;

public interface RefreshSubscription {
    void refresh(UUID accountId);
}
