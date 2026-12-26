package com.timereport.agreement.adapter.in.rest;

import lombok.Builder;

import java.util.List;

@Builder
public record ProcessingAgreementResponse(AgreementTermsResponse current, AgreementTermsResponse subprocessors,
                                          List<AgreementAcceptanceResponse> acceptances) {
    public ProcessingAgreementResponse {
        acceptances = List.copyOf(acceptances);
    }
}
