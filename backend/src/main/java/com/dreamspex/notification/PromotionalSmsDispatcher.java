package com.dreamspex.notification;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class PromotionalSmsDispatcher {
    private static final Logger log = LoggerFactory.getLogger(PromotionalSmsDispatcher.class);
    private final PromotionalSmsCampaignService campaigns;
    private final SmsGateway gateway;
    private final SmsProperties properties;

    public PromotionalSmsDispatcher(PromotionalSmsCampaignService campaigns, SmsGateway gateway,
                                    SmsProperties properties) {
        this.campaigns = campaigns;
        this.gateway = gateway;
        this.properties = properties;
    }

    @Scheduled(fixedDelayString = "${dreamspex.sms.promotional-dispatch-delay-ms:5000}",
            scheduler = "promotionalSmsTaskScheduler")
    public void dispatch() {
        campaigns.recoverExpiredClaims();
        for (String id : campaigns.claimReadyBatch()) send(id);
    }

    private void send(String id) {
        var maybeDelivery = campaigns.loadClaimed(id);
        if (maybeDelivery.isEmpty()) return;
        var delivery = maybeDelivery.get();
        if (!campaigns.hasCurrentConsent(delivery)) {
            log.info("Promotional SMS recipient skipped campaignId={} recipientId={} reason=consent_or_customer_state",
                    delivery.campaignId(), id);
            campaigns.markSkipped(id);
            return;
        }
        boolean msg91Gateway = gateway instanceof Msg91SmsGateway;
        String endpoint = msg91Gateway ? safeEndpoint(properties.getMsg91FlowUrl()) : "<not-used>";
        String routeSource = msg91Gateway ? "MSG91_FLOW_TEMPLATE_CONFIGURATION" : "<not-used>";
        try {
            Map<String, String> variables = campaigns.variablesFor(delivery);
            log.info("Promotional SMS submission started campaignId={} recipientId={} provider={} endpoint={} "
                            + "routeSource={} templateId={} mobile={}",
                    delivery.campaignId(), id, msg91Gateway ? "MSG91" : "MOCK", endpoint, routeSource,
                    delivery.templateId(), maskPhone(delivery.phoneNumber()));
            SmsSubmission submission = gateway.send(delivery.phoneNumber(), delivery.templateId(), variables);
            if (!"MSG91".equalsIgnoreCase(submission.provider())) {
                String reason = "No MSG91 request was made because the mock SMS provider was selected.";
                campaigns.markUnknown(id, reason, submission.httpStatus(), submission.responseBody());
                log.warn("Promotional SMS was not submitted to MSG91 campaignId={} recipientId={} provider={}",
                        delivery.campaignId(), id, submission.provider());
                return;
            }
            if (!"success".equalsIgnoreCase(submission.responseType())) {
                String reason = "MSG91 did not confirm successful acceptance of the request.";
                campaigns.markUnknown(id, reason, submission.httpStatus(), submission.responseBody());
                log.warn("MSG91 response did not confirm promotional SMS submission campaignId={} recipientId={} "
                                + "httpStatus={} responseType={} requestId={}",
                        delivery.campaignId(), id, submission.httpStatus(), submission.responseType(),
                        submission.requestId());
                return;
            }
            campaigns.markSubmitted(id, submission);
            log.info("Promotional SMS submitted campaignId={} recipientId={} endpoint={} routeSource={} templateId={} "
                            + "httpStatus={} responseType={} requestId={} messageId={} response={}",
                    delivery.campaignId(), id, endpoint, routeSource, delivery.templateId(), submission.httpStatus(),
                    submission.responseType(), submission.requestId(), submission.messageId(),
                    logResponse(submission.responseBody()));
        } catch (SmsProviderException exception) {
            log.warn("Promotional SMS API request failed campaignId={} recipientId={} templateId={} "
                            + "endpoint={} routeSource={} httpStatus={} retryable={} response={} error={}",
                    delivery.campaignId(), id, delivery.templateId(), endpoint, routeSource,
                    exception.getHttpStatus(),
                    exception.isRetryable(), logResponse(exception.getProviderResponse()), exception.getMessage());
            if (exception.isRetryable()) {
                campaigns.markUnknown(id, exception.getMessage(), exception.getHttpStatus(),
                        exception.getProviderResponse());
            } else {
                campaigns.markFailed(id, exception.getMessage(), exception.getHttpStatus(),
                        exception.getProviderResponse());
            }
        }
    }

    private String maskPhone(String phoneNumber) {
        String digits = phoneNumber == null ? "" : phoneNumber.replaceAll("\\D", "");
        return digits.length() <= 4 ? "Unavailable" : "******" + digits.substring(digits.length() - 4);
    }

    private String safeEndpoint(String value) {
        try {
            java.net.URI uri = java.net.URI.create(value);
            if (uri.getScheme() == null || uri.getHost() == null) return "<invalid>";
            String port = uri.getPort() < 0 ? "" : ":" + uri.getPort();
            String path = uri.getRawPath() == null ? "" : uri.getRawPath();
            return uri.getScheme() + "://" + uri.getHost() + port + path;
        } catch (IllegalArgumentException exception) {
            return "<invalid>";
        }
    }

    private String logResponse(String response) {
        if (response == null || response.isBlank()) return "<empty>";
        return response.length() <= 512 ? response : response.substring(0, 512);
    }
}
