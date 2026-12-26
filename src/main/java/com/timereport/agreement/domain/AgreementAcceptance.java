package com.timereport.agreement.domain;

import lombok.Builder;

import java.time.Instant;
import java.util.UUID;

@Builder
public record AgreementAcceptance(UUID id, AgreementTerms terms, String companyName, String organizationNumber,
                                  String representativeName, String accountEmail, Instant acceptedAt,
                                  String subprocessorVersion, String subprocessorText) {
    public static String singleLine(String value) {
        String cleaned = value.strip();
        if (cleaned.isEmpty() || cleaned.codePoints().anyMatch(Character::isISOControl))
            throw new IllegalArgumentException("Ange företagsuppgifter och namn på en rad.");
        return cleaned;
    }
}
