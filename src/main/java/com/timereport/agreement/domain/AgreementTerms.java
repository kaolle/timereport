package com.timereport.agreement.domain;

import lombok.Builder;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.regex.Pattern;

@Builder
public record AgreementTerms(String version, String digest, String text) {
    private static final Pattern DRAFT = Pattern.compile("(?im)^\\s*>?\\s*utkast\\b|[⟦⟧]");

    public static AgreementTerms finalized(String label, String body) {
        if (label == null || !label.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,39}"))
            throw new IllegalArgumentException("Ange en version med högst 40 tecken, exempelvis 2026-12-01.");
        if (body == null || body.isBlank() || body.length() > 30000)
            throw new IllegalArgumentException("Ange hela avtalstexten med högst 30 000 tecken.");
        var lines = body.lines().iterator();
        for (int lineNumber = 1; lines.hasNext(); lineNumber++) {
            if (DRAFT.matcher(lines.next()).find())
                throw new IllegalArgumentException("Kontrollera rad %d i avtalstexten. Ta bort utkastmarkeringen eller ersätt uppgiften inom ⟦ ⟧."
                        .formatted(lineNumber));
        }
        try {
            String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(body.getBytes(StandardCharsets.UTF_8)));
            return AgreementTerms.builder().version(label).text(body).digest(digest).build();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is required to identify the agreement text.", e);
        }
    }
}
