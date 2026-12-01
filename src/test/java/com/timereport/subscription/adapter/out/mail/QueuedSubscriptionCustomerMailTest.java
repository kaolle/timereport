package com.timereport.subscription.adapter.out.mail;

import com.timereport.mail.application.port.in.QueueMail;
import com.timereport.mail.domain.MailMessage;
import com.timereport.subscription.domain.SubscriptionNotice;
import com.timereport.subscription.domain.SubscriptionPlan;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.time.Instant;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class QueuedSubscriptionCustomerMailTest {
    @Test
    void cancellationAndPaymentProblemsUseSeparateQueuedMessagesAndAnInternalLoginLink() {
        QueueMail queue = mock(QueueMail.class);
        var mail = new QueuedSubscriptionCustomerMail(queue, "no-reply@example.test", "https://time.example.test");
        UUID account = UUID.randomUUID();
        Instant until = Instant.parse("2026-12-24T12:00:00Z");
        mail.queue(new SubscriptionNotice(UUID.randomUUID(), account, "sub_test", SubscriptionNotice.Kind.CANCELLATION,
                SubscriptionPlan.YEARLY, until, null), "buyer@example.test");
        mail.queue(new SubscriptionNotice(UUID.randomUUID(), account, "sub_test", SubscriptionNotice.Kind.PAYMENT_PROBLEM,
                SubscriptionPlan.MONTHLY, until, until.plusSeconds(604800)), "buyer@example.test");
        var messages = ArgumentCaptor.forClass(MailMessage.class);
        verify(queue, times(2)).enqueue(any(), messages.capture(), any());
        var cancellation = messages.getAllValues().getFirst();
        assertEquals("buyer@example.test", cancellation.recipient());
        assertTrue(cancellation.subject().contains("uppsagt"));
        assertTrue(cancellation.text().contains("24 december 2026"));
        assertTrue(cancellation.text().contains("förnyas inte automatiskt"));
        assertTrue(cancellation.text().contains("https://time.example.test/?subscription=manage"));
        assertFalse(cancellation.text().contains("billing.stripe.com"));
        assertTrue(cancellation.html().contains("href=\"https://time.example.test/?subscription=manage\""));
        assertTrue(cancellation.html().contains("Logga in och hantera abonnemang</a>"));
        assertTrue(messages.getAllValues().get(1).text().contains("bankens verifiering"));
        mail.cancelPaymentProblems(account);
        verify(queue).cancel(account, "subscription-payment");
    }
}
