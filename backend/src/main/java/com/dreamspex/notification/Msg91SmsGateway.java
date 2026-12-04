package com.dreamspex.notification;

import com.dreamspex.auth.PhoneNumberNormalizer;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

public class Msg91SmsGateway implements SmsGateway {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final RestClient client;
    private final String authKey;
    private final String flowUrl;

    public Msg91SmsGateway(RestClient.Builder builder, SmsProperties properties) {
        this.client = builder.build();
        this.authKey = properties.getMsg91AuthKey();
        this.flowUrl = properties.getMsg91FlowUrl();
        if (authKey == null || authKey.isBlank()) {
            throw new IllegalStateException("DREAMSPEX_SMS_MSG91_AUTH_KEY is required when MSG91 SMS is enabled.");
        }
    }

    @Override
    public SmsSubmission send(String phoneNumber, String templateId, Map<String, String> variables) {
        if (templateId == null || templateId.isBlank()) {
            throw new SmsProviderException("The approved MSG91 DLT flow template is not configured.", false);
        }
        String normalizedPhone = PhoneNumberNormalizer.normalize(phoneNumber);
        if (normalizedPhone == null) {
            throw new SmsProviderException("A valid international phone number is required.", false);
        }

        Map<String, String> recipient = new LinkedHashMap<>();
        recipient.put("mobiles", normalizedPhone.substring(1));
        variables.forEach(recipient::put);
        Map<String, Object> body = Map.of("template_id", templateId, "recipients", List.of(recipient));

        try {
            ResponseEntity<String> httpResponse = client.post()
                    .uri(flowUrl)
                    .header("authkey", authKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve().toEntity(String.class);
            int httpStatus = httpResponse.getStatusCode().value();
            String safeResponse = safeResponse(httpResponse.getBody(), normalizedPhone);
            JsonNode response = parse(httpResponse.getBody());
            String type = response == null ? "" : response.path("type").asText();
            if (response == null) {
                throw new SmsProviderException("MSG91 returned an unreadable submission response.",
                        true, httpStatus, safeResponse);
            }
            if ("error".equalsIgnoreCase(type)) {
                String providerMessage = response.path("message").asText(null);
                String error = safeError(providerMessage, normalizedPhone);
                if (isBlank(error)) error = "MSG91 rejected the SMS request.";
                throw new SmsProviderException("MSG91 rejected the SMS request: " + error,
                        false, httpStatus, safeResponse);
            }
            String requestId = response.path("request_id").asText(null);
            String messageId = response.path("message_id").asText(null);
            if (isBlank(requestId) && "success".equalsIgnoreCase(type)) {
                requestId = response.path("message").asText(null);
            }
            if (isBlank(requestId) && isBlank(messageId)) {
                throw new SmsProviderException("MSG91 returned no verifiable request identifier.",
                        true, httpStatus, safeResponse);
            }
            return new SmsSubmission("MSG91", requestId, messageId, type, httpStatus, safeResponse, Instant.now());
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            JsonNode errorResponse = parse(exception.getResponseBodyAsString());
            String error = safeError(errorResponse == null ? null
                    : errorResponse.path("message").asText(null), normalizedPhone);
            throw new SmsProviderException("MSG91 request failed with HTTP " + status
                    + (isBlank(error) ? "." : ": " + error),
                    status == 408 || status == 429 || status >= 500, status,
                    safeResponse(exception.getResponseBodyAsString(), normalizedPhone));
        } catch (RestClientException exception) {
            throw new SmsProviderException("MSG91 could not be reached.", true, exception);
        }
    }

    private JsonNode parse(String body) {
        if (body == null || body.isBlank()) return null;
        try {
            return JSON.readTree(body);
        } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
            return null;
        }
    }

    private String safeResponse(String body, String phoneNumber) {
        if (body == null || body.isBlank()) return null;
        String safe = body.replace(authKey, "[REDACTED]");
        String digits = phoneNumber.startsWith("+") ? phoneNumber.substring(1) : phoneNumber;
        safe = safe.replace(phoneNumber, maskPhone(phoneNumber)).replace(digits, maskPhone(phoneNumber));
        return safe;
    }

    private String safeError(String value, String phoneNumber) {
        if (isBlank(value)) return null;
        String safe = value.replace(authKey, "[REDACTED]");
        String digits = phoneNumber.startsWith("+") ? phoneNumber.substring(1) : phoneNumber;
        safe = safe.replace(phoneNumber, maskPhone(phoneNumber)).replace(digits, maskPhone(phoneNumber));
        return safe.length() <= 400 ? safe : safe.substring(0, 400);
    }

    private String maskPhone(String phoneNumber) {
        String digits = phoneNumber.replaceAll("\\D", "");
        return digits.length() <= 4 ? "****" : "******" + digits.substring(digits.length() - 4);
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
