package com.timereport.subscription.adapter.out.mail;

import com.timereport.mail.adapter.out.SmtpAddress;
import com.timereport.mail.application.port.in.QueueMail;
import com.timereport.mail.domain.MailMessage;
import com.timereport.mail.domain.MailReference;
import com.timereport.subscription.application.port.out.SubscriptionCustomerMail;
import com.timereport.subscription.domain.SubscriptionNotice;
import com.timereport.subscription.domain.SubscriptionPlan;
import jakarta.enterprise.context.ApplicationScoped;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.UUID;

@ApplicationScoped
public class QueuedSubscriptionCustomerMail implements SubscriptionCustomerMail {
    public static final String PAYMENT_TYPE = "subscription-payment";
    private final QueueMail queue;
    private final String from;
    private final String manageUrl;

    public QueuedSubscriptionCustomerMail(QueueMail queue, @ConfigProperty(name = "quarkus.mailer.from") String from,
                                          @ConfigProperty(name = "auth.public-url") String publicUrl) {
        this.queue = queue;
        this.from = SmtpAddress.named("Tidrapporten", from);
        this.manageUrl = SubscriptionMailLinks.manage(publicUrl);
    }

    @Override
    public void queue(SubscriptionNotice notice, String recipientEmail) {
        String plan = notice.plan() == SubscriptionPlan.MONTHLY ? "månadsabonnemang" : "årsabonnemang";
        String subject;
        String body;
        switch (notice.kind()) {
            case CANCELLATION -> {
                subject = "Ditt abonnemang på Tidrapporten är uppsagt";
                body = "Uppsägningen av ditt " + plan + " är bekräftad. Abonnemanget förnyas inte automatiskt.\n\n"
                        + (notice.accessUntil() == null ? "Du har ingen bekräftad betald period."
                        : "Din redan betalda åtkomst gäller till " + date(notice.accessUntil()) + ".");
            }
            case PAYMENT_PROBLEM -> {
                subject = "Kontrollera betalningen för Tidrapporten";
                body = "Betalningen för ditt " + plan + " behöver åtgärdas. Öppna kundportalen för att kontrollera "
                        + "betalningen, byta kort eller slutföra bankens verifiering.\n\n"
                        + (notice.graceUntil() == null ? "Fakturering öppnas när betalningen har bekräftats."
                        : "Betala före " + date(notice.graceUntil()) + " för att behålla åtkomsten till Fakturering.");
            }
            case ENDED_UNPAID -> {
                subject = "Ditt abonnemang på Tidrapporten har avslutats";
                body = "Ditt " + plan + " har avslutats eftersom förnyelsen inte betalades i tid. "
                        + "Du kan starta ett nytt abonnemang när du behöver Fakturering igen.";
            }
            default -> throw new IllegalArgumentException("Unknown subscription notice");
        }
        body += "\n\nDin registrerade tid och dina fakturor finns kvar. Du kan fortsätta registrera tid utan abonnemang."
                + "\n\nLogga in och hantera abonnemang:\n" + manageUrl;
        String type = notice.kind() == SubscriptionNotice.Kind.PAYMENT_PROBLEM ? PAYMENT_TYPE : "subscription-cancellation";
        queue.enqueue(new MailReference(notice.accountId(), type, notice.id()),
                MailMessage.builder().from(from).recipient(recipientEmail).subject(subject).text(body).html(SubscriptionMailLinks.html(body, manageUrl)).build(),
                Instant.now().plus(Duration.ofDays(7)));
    }

    @Override
    public void cancelPaymentProblems(UUID accountId) { queue.cancel(accountId, PAYMENT_TYPE); }

    private String date(Instant value) {
        return DateTimeFormatter.ofPattern("d MMMM uuuu", Locale.forLanguageTag("sv-SE"))
                .withZone(ZoneId.of("Europe/Stockholm")).format(value);
    }
}
