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

    public PromotionalSmsDispatcher(PromotionalSmsCampaignService campaigns, SmsGateway gateway) {
        this.campaigns = campaigns;
        this.gateway = gateway;
    }

    @Scheduled(fixedDelayString = "${dreamspex.sms.promotional-dispatch-delay-ms:5000}",
            scheduler = "promotionalSmsTaskScheduler")
    public void dispatch() {
        campaigns.recoverExpiredClaims();
        for (String id : campaigns.claimReadyBatch()) send(id);
    }

    private void send(String id) {
        var delivery = campaigns.loadClaimed(id)
                .orElseThrow(() -> new IllegalStateException("Claimed promotional SMS recipient could not be reloaded."));
        if (!campaigns.hasCurrentConsent(delivery)) {
            campaigns.markSkipped(id);
            return;
        }
        try {
            Map<String, String> variables = campaigns.variablesFor(delivery);
            campaigns.markSent(id, gateway.send(delivery.phoneNumber(), delivery.templateId(), variables));
        } catch (SmsProviderException exception) {
            log.warn("Promotional SMS delivery failed for recipient {}: {}", id, exception.getMessage());
            if (exception.isRetryable()) campaigns.markUnknown(id, exception.getMessage());
            else campaigns.markFailed(id, exception.getMessage());
        }
    }
}
