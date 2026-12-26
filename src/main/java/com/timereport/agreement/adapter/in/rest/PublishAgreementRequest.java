package com.timereport.agreement.adapter.in.rest;

import lombok.Builder;

@Builder
public record PublishAgreementRequest(String version, String text) {
}
