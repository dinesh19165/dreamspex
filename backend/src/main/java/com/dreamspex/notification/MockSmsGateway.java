package com.dreamspex.notification;

import java.util.Map;
import java.util.UUID;
import java.time.Instant;

public class MockSmsGateway implements SmsGateway {
    @Override
    public SmsSubmission send(String phoneNumber, String templateId, Map<String, String> variables) {
        return new SmsSubmission("MOCK", "mock-" + UUID.randomUUID(), null, "mock", null,
                "{\"type\":\"mock\",\"message\":\"No MSG91 request was made.\"}", Instant.now());
    }
}
