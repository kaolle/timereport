package com.timereport.agreement.configuration;

import com.timereport.agreement.application.port.in.ProcessingAgreements;
import com.timereport.agreement.application.port.out.AgreementRepository;
import com.timereport.agreement.application.service.ProcessingAgreementService;
import com.timereport.agreement.domain.AgreementTerms;
import io.quarkus.runtime.Startup;
import io.quarkus.runtime.annotations.RegisterResources;
import jakarta.enterprise.inject.Produces;
import jakarta.inject.Singleton;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Optional;

@RegisterResources(globs = "agreements/PERSONUPPGIFTSBITRADESAVTAL.md")
public class ProcessingAgreementConfiguration {

    @Produces
    @Singleton
    @Startup
    ProcessingAgreements processingAgreements(AgreementRepository repository,
            @ConfigProperty(name = "processing-agreement.version") Optional<String> version,
            @ConfigProperty(name = "processing-agreement.text") Optional<String> text) {
        return new ProcessingAgreementService(configuredTerms(version, text), repository, Clock.systemUTC());
    }

    private Optional<AgreementTerms> configuredTerms(Optional<String> version, Optional<String> text) {
        if (version.isEmpty() && text.isEmpty()) {
            try (var stream = getClass().getResourceAsStream("/agreements/PERSONUPPGIFTSBITRADESAVTAL.md")) {
                if (stream == null) throw new IllegalStateException("Avtalsvillkoren saknas.");
                return Optional.of(AgreementTerms.finalized("2026-12-26",
                        new String(stream.readAllBytes(), StandardCharsets.UTF_8)));
            } catch (IOException e) {
                throw new IllegalStateException("Avtalsvillkoren kunde inte läsas.", e);
            }
        }
        String label = version.orElse("");
        String body = text.orElse("");
        try {
            return Optional.of(AgreementTerms.finalized(label, body));
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("Configure a valid version and finalized text for the processing agreement.", e);
        }
    }
}
