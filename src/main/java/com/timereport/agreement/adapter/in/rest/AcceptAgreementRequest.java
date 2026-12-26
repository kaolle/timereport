package com.timereport.agreement.adapter.in.rest;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Builder;

@Builder
public record AcceptAgreementRequest(@NotBlank @Size(max = 40) String version,
                                     @NotBlank @Pattern(regexp = "[0-9a-f]{64}") String digest,
                                     @NotBlank @Size(max = 200) String companyName,
                                     @NotBlank @Size(max = 40) String organizationNumber,
                                     @NotBlank @Size(max = 150) String representativeName,
                                     @NotBlank @Size(max = 40) String subprocessorVersion,
                                     @AssertTrue boolean authorized) {
}
