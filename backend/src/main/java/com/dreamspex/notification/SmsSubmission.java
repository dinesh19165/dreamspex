package com.dreamspex.notification;

import java.time.Instant;

public record SmsSubmission(String provider, String requestId, String messageId, String responseType, Integer httpStatus,
                            String responseBody, Instant submittedAt) {}
