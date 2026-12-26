package com.timereport.agreement.application.port.out;

import com.timereport.agreement.domain.AgreementAcceptance;
import com.timereport.agreement.domain.AgreementTerms;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgreementRepository {
    Optional<AgreementTerms> latestPublication();
    boolean publish(AgreementTerms terms, UUID administrator);
    AgreementTerms subprocessors();
    boolean publishSubprocessors(AgreementTerms list, UUID administrator);
    List<AgreementAcceptance> history(UUID accountId);
    Optional<AgreementAcceptance> find(UUID accountId, UUID acceptanceId);
    boolean accepted(UUID accountId, AgreementTerms terms);
    boolean hasOnlyEarlierAcceptances(UUID accountId, AgreementTerms terms);
    Optional<AgreementAcceptance> accept(UUID accountId, AgreementTerms terms, String companyName, String organizationNumber,
                               String representativeName, Instant acceptedAt, String subprocessorVersion);
}
