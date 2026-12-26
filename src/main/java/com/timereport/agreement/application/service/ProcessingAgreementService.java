package com.timereport.agreement.application.service;

import com.timereport.agreement.application.port.in.ProcessingAgreements;
import com.timereport.agreement.application.port.out.AgreementRepository;
import com.timereport.agreement.domain.AgreementAcceptance;
import com.timereport.agreement.domain.AgreementTerms;

import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public class ProcessingAgreementService implements ProcessingAgreements {
    private final Optional<AgreementTerms> configured;
    private final AgreementRepository repository;
    private final Clock clock;

    public ProcessingAgreementService(Optional<AgreementTerms> current, AgreementRepository repository, Clock clock) {
        this.configured = current;
        this.repository = repository;
        this.clock = clock;
    }

    @Override
    public Optional<AgreementTerms> current() {
        return repository.latestPublication().or(() -> configured);
    }

    @Override
    public Optional<AgreementTerms> publish(String version, String text, UUID administrator) {
        var terms = AgreementTerms.finalized(version, text);
        if (configured.filter(existing -> existing.version().equals(version)).isPresent()) return Optional.empty();
        return repository.publish(terms, administrator) ? Optional.of(terms) : Optional.empty();
    }

    @Override
    public AgreementTerms subprocessors() {
        return repository.subprocessors();
    }

    @Override
    public Optional<AgreementTerms> publishSubprocessors(String version, String text, UUID administrator) {
        var list = AgreementTerms.finalized(version, text);
        return repository.publishSubprocessors(list, administrator) ? Optional.of(list) : Optional.empty();
    }

    @Override
    public List<AgreementAcceptance> history(UUID accountId) {
        return repository.history(accountId);
    }

    @Override
    public Optional<AgreementAcceptance> find(UUID accountId, UUID acceptanceId) {
        return repository.find(accountId, acceptanceId);
    }

    @Override
    public Optional<AgreementAcceptance> accept(UUID accountId, String expectedVersion, String expectedDigest,
                                                String companyName, String organizationNumber, String representativeName,
                                                String subprocessorVersion) {
        return current().filter(terms -> terms.version().equals(expectedVersion) && terms.digest().equals(expectedDigest))
                .flatMap(terms -> repository.accept(accountId, terms, AgreementAcceptance.singleLine(companyName),
                        AgreementAcceptance.singleLine(organizationNumber), AgreementAcceptance.singleLine(representativeName),
                        clock.instant(), subprocessorVersion));
    }

    @Override
    public boolean hasAcceptedCurrent(UUID accountId) {
        return current().filter(terms -> repository.accepted(accountId, terms)).isPresent();
    }

    @Override
    public Optional<String> pendingUpdate(UUID accountId) {
        return current().filter(terms -> repository.hasOnlyEarlierAcceptances(accountId, terms))
                .map(AgreementTerms::version);
    }
}
