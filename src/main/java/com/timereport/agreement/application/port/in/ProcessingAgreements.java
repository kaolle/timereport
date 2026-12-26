package com.timereport.agreement.application.port.in;

import com.timereport.agreement.domain.AgreementAcceptance;
import com.timereport.agreement.domain.AgreementTerms;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProcessingAgreements {
    Optional<AgreementTerms> current();
    Optional<AgreementTerms> publish(String version, String text, UUID administrator);
    AgreementTerms subprocessors();
    Optional<AgreementTerms> publishSubprocessors(String version, String text, UUID administrator);
    List<AgreementAcceptance> history(UUID accountId);
    Optional<AgreementAcceptance> find(UUID accountId, UUID acceptanceId);
    Optional<AgreementAcceptance> accept(UUID accountId, String expectedVersion, String expectedDigest,
                                         String companyName, String organizationNumber, String representativeName, String subprocessorVersion);
    boolean hasAcceptedCurrent(UUID accountId);
    Optional<String> pendingUpdate(UUID accountId);
}
