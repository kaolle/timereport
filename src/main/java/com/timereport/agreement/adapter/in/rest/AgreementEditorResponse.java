package com.timereport.agreement.adapter.in.rest;

import lombok.Builder;

@Builder
public record AgreementEditorResponse(String currentVersion, String text) {
}
