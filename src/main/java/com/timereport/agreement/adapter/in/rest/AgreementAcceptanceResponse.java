package com.timereport.agreement.adapter.in.rest;

import com.timereport.agreement.domain.AgreementAcceptance;
import lombok.Builder;

import java.time.Instant;
import java.util.UUID;

@Builder
public record AgreementAcceptanceResponse(UUID id, String version, String digest, String companyName,
                                          String organizationNumber, String representativeName, Instant acceptedAt) {
    static AgreementAcceptanceResponse from(AgreementAcceptance acceptance) {
        return builder().id(acceptance.id()).version(acceptance.terms().version()).digest(acceptance.terms().digest())
                .companyName(acceptance.companyName()).organizationNumber(acceptance.organizationNumber())
                .representativeName(acceptance.representativeName()).acceptedAt(acceptance.acceptedAt()).build();
    }
}
