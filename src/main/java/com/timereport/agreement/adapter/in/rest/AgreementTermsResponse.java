package com.timereport.agreement.adapter.in.rest;

import com.timereport.agreement.domain.AgreementTerms;
import lombok.Builder;

@Builder
public record AgreementTermsResponse(String version, String digest, String text) {
    static AgreementTermsResponse from(AgreementTerms terms) {
        return builder().version(terms.version()).digest(terms.digest()).text(terms.text()).build();
    }
}
