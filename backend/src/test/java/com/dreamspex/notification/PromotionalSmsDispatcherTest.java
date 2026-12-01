package com.dreamspex.notification;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;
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
                "recipient-1", "campaign-1", "+919876543210", "promo-template", "SAVE20");
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(true);
        when(campaigns.variablesFor(delivery)).thenReturn(Map.of("VAR1", "Customer", "VAR2", "SAVE20"));
        when(gateway.send(delivery.phoneNumber(), delivery.templateId(),
                Map.of("VAR1", "Customer", "VAR2", "SAVE20"))).thenReturn("msg-123");

        new PromotionalSmsDispatcher(campaigns, gateway).dispatch();

        verify(campaigns).markSent("recipient-1", "msg-123");
    }

    @Test
    void skipsRevokedConsentAndNeverCallsProvider() {
        var delivery = new PromotionalSmsCampaignService.Delivery(
                "recipient-1", "campaign-1", "+919876543210", "promo-template", "SAVE20");
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(false);

        new PromotionalSmsDispatcher(campaigns, gateway).dispatch();

        verify(campaigns).markSkipped("recipient-1");
        verify(gateway, never()).send(eq(delivery.phoneNumber()), eq(delivery.templateId()), eq(Map.of()));
    }

    @Test
    void marksUncertainProviderOutcomesAsUnknownInsteadOfRetryingThem() {
        var delivery = new PromotionalSmsCampaignService.Delivery(
                "recipient-1", "campaign-1", "+919876543210", "promo-template", "SAVE20");
        when(campaigns.claimReadyBatch()).thenReturn(List.of("recipient-1"));
        when(campaigns.loadClaimed("recipient-1")).thenReturn(Optional.of(delivery));
        when(campaigns.hasCurrentConsent(delivery)).thenReturn(true);
        when(campaigns.variablesFor(delivery)).thenReturn(Map.of());
        when(gateway.send(delivery.phoneNumber(), delivery.templateId(), Map.of()))
                .thenThrow(new SmsProviderException("MSG91 could not be reached.", true));

        new PromotionalSmsDispatcher(campaigns, gateway).dispatch();

        verify(campaigns).markUnknown("recipient-1", "MSG91 could not be reached.");
        verify(campaigns, never()).markFailed("recipient-1", "MSG91 could not be reached.");
    }
}
