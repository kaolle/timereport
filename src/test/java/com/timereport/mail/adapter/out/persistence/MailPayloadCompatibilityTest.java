package com.timereport.mail.adapter.out.persistence;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timereport.mail.domain.MailMessage;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class MailPayloadCompatibilityTest {
    @Test
    void existingTextOnlyQueuePayloadsStillDeserializeAndHtmlSurvivesEncryption() throws Exception {
        var mapper = new ObjectMapper();
        var old = mapper.readValue("""
                {"from":"sender@example.test","recipient":"buyer@example.test","replyTo":null,
                 "cc":[],"bcc":[],"subject":"Test","text":"Plain message","attachments":[]}
                """, MailMessage.class);
        assertEquals("Plain message", old.text());
        assertNull(old.html());
        var codec = new EncryptedMailPayload("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", mapper);
        var message = MailMessage.builder().from("sender@example.test").recipient("buyer@example.test")
                .subject("Test").text("Plain fallback").html("<p>HTML message</p>").build();
        assertEquals(message, codec.decrypt(codec.encrypt(message)));
        assertFalse(message.toString().contains("HTML message"));
    }
}
