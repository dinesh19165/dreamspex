package com.dreamspex.notification;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class PromotionalSmsDispatcherTest {
    @Mock PromotionalSmsCampaignService campaigns;
    @Mock SmsGateway gateway;

    @Test
    void sendsOnlyWhenTheCurrentCustomerConsentIsStillValid() {
        var delivery = new PromotionalSmsCampaignService.Delivery(
                "recipient-1", "campaign-1", "+919876543210", "promo-template",
                "DreamSpex offer for {{name}}: {{offerCode}}", "SAVE20");
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(true);
        when(campaigns.variablesFor(delivery)).thenReturn(Map.of("VAR1", "Customer", "VAR2", "SAVE20"));
        when(gateway.send(delivery.phoneNumber(), delivery.templateId(),
                Map.of("VAR1", "Customer", "VAR2", "SAVE20")))
                .thenReturn(new SmsSubmission("MSG91", "msg-123", null, "success", 200,
                        "{\"type\":\"success\",\"request_id\":\"msg-123\"}", Instant.now()));

        new PromotionalSmsDispatcher(campaigns, gateway, new SmsProperties()).dispatch();

        verify(campaigns).markSubmitted(eq("recipient-1"), org.mockito.ArgumentMatchers.any(SmsSubmission.class));
    }

    @Test
    void skipsRevokedConsentAndNeverCallsProvider() {
        var delivery = new PromotionalSmsCampaignService.Delivery(
                "recipient-1", "campaign-1", "+919876543210", "promo-template",
                "DreamSpex offer for {{name}}: {{offerCode}}", "SAVE20");
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(false);

        new PromotionalSmsDispatcher(campaigns, gateway, new SmsProperties()).dispatch();

        verify(campaigns).markSkipped("recipient-1");
        verify(gateway, never()).send(eq(delivery.phoneNumber()), eq(delivery.templateId()), eq(Map.of()));
    }

    @Test
    void marksUncertainProviderOutcomesAsUnknownInsteadOfRetryingThem() {
        var delivery = new PromotionalSmsCampaignService.Delivery(
                "recipient-1", "campaign-1", "+919876543210", "promo-template",
                "DreamSpex offer for {{name}}: {{offerCode}}", "SAVE20");
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(true);
        when(campaigns.variablesFor(delivery)).thenReturn(Map.of());
        when(gateway.send(delivery.phoneNumber(), delivery.templateId(), Map.of()))
                .thenThrow(new SmsProviderException("MSG91 could not be reached.", true));

        new PromotionalSmsDispatcher(campaigns, gateway, new SmsProperties()).dispatch();

        verify(campaigns).markUnknown("recipient-1", "MSG91 could not be reached.", null, null);
        verify(campaigns, never()).markFailed("recipient-1", "MSG91 could not be reached.", null, null);
    }

    @Test
    void neverCountsMockProviderAsASubmissionToMsg91() {
        var delivery = new PromotionalSmsCampaignService.Delivery(
                "recipient-1", "campaign-1", "+919876543210", "promo-template",
                "DreamSpex offer for {{name}}: {{offerCode}}", "SAVE20");
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(true);
        when(campaigns.variablesFor(delivery)).thenReturn(Map.of());
        when(gateway.send(delivery.phoneNumber(), delivery.templateId(), Map.of()))
                .thenReturn(new SmsSubmission("MOCK", "mock-123", null, "mock", null,
                        "{\"type\":\"mock\"}", Instant.now()));

        new PromotionalSmsDispatcher(campaigns, gateway, new SmsProperties()).dispatch();

        verify(campaigns).markUnknown("recipient-1",
                "No MSG91 request was made because the mock SMS provider was selected.", null, "{\"type\":\"mock\"}");
        verify(campaigns, never()).markSubmitted(org.mockito.ArgumentMatchers.eq("recipient-1"),
                org.mockito.ArgumentMatchers.any(SmsSubmission.class));
    }

    @Test
    void doesNotCountAnUnverifiedMsg91ResponseAsSubmitted() {
        var delivery = new PromotionalSmsCampaignService.Delivery(
                "recipient-1", "campaign-1", "+919876543210", "promo-template",
                "DreamSpex offer for {{name}}: {{offerCode}}", "SAVE20");
        SmsSubmission responseWithoutSuccessType = new SmsSubmission("MSG91", "request-123", null,
                "", 200, "{\"request_id\":\"request-123\"}", Instant.now());
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(true);
        when(campaigns.variablesFor(delivery)).thenReturn(Map.of());
        when(gateway.send(delivery.phoneNumber(), delivery.templateId(), Map.of()))
                .thenReturn(responseWithoutSuccessType);

        new PromotionalSmsDispatcher(campaigns, gateway, new SmsProperties()).dispatch();

        verify(campaigns).markUnknown("recipient-1",
                "MSG91 did not confirm successful acceptance of the request.", 200,
                responseWithoutSuccessType.responseBody());
        verify(campaigns, never()).markSubmitted(eq("recipient-1"),
                org.mockito.ArgumentMatchers.any(SmsSubmission.class));
    }
}
