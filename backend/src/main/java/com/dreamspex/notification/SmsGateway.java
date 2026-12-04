package com.dreamspex.notification;

import java.util.Map;

public interface SmsGateway {
    SmsSubmission send(String phoneNumber, String templateId, Map<String, String> variables);
}
