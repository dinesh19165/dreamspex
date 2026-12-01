package com.dreamspex.notification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dreamspex.audit.AdminActivityLogService;
import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.CustomerProfileRepository;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.common.ApiException;
import com.dreamspex.security.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;

@ExtendWith(MockitoExtension.class)
class PromotionalSmsCampaignServiceTest {
    @Mock PromotionalSmsCampaignRepository campaigns;
    @Mock PromotionalSmsRecipientRepository recipients;
    @Mock UserRepository users;
    @Mock CustomerProfileRepository profiles;
    @Mock CurrentUser currentUser;
    @Mock AdminActivityLogService activityLogs;
    @Mock Authentication authentication;
    @Mock HttpServletRequest request;
    private SmsProperties properties;
    private PromotionalSmsCampaignService service;

    @BeforeEach
    void setUp() {
        properties = new SmsProperties();
        properties.setPromotionalTemplateId("promo-approved-1");
        properties.setPromotionalTemplateBody("DreamSpex offer for {{name}}: {{offerCode}}");
        service = new PromotionalSmsCampaignService(campaigns, recipients, users, profiles, properties,
                currentUser, activityLogs);
    }

    @Test
    void previewUsesTheConfiguredPromotionalTemplateAndSelectedEligibleRecipients() {
        User customer = customer("customer-1", "+919876543210");
        when(users.findEligiblePromotionalSmsCustomersByIdIn(List.of("customer-1"))).thenReturn(List.of(customer));

        var result = service.preview(new PromotionalSmsDtos.PreviewRequest(List.of("customer-1"), null, "SAVE20"));

        assertEquals(1, result.recipientCount());
        assertEquals("DreamSpex offer for Customer: SAVE20", result.messagePreview());
        assertEquals("promo-approved-1", service.template().id());
    }

    @Test
    void filterPreviewUsesSearchDatesAndAccountStatusToResolveEligibleAudience() {
        User customer = customer("customer-1", "+919876543210");
        var filter = new PromotionalSmsDtos.CustomerFilter(
                "Jane", "ACTIVE", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31));
        when(users.findEligiblePromotionalSmsCustomers(eq("Jane"),
                eq(LocalDate.of(2026, 1, 1).atStartOfDay(java.time.ZoneId.of("Asia/Kolkata")).toInstant()),
                eq(LocalDate.of(2026, 2, 1).atStartOfDay(java.time.ZoneId.of("Asia/Kolkata")).toInstant()),
                any(org.springframework.data.domain.Pageable.class))).thenReturn(List.of(customer));

        var result = service.preview(new PromotionalSmsDtos.PreviewRequest(null, filter, "SAVE20"));

        assertEquals(1, result.recipientCount());
        verify(users).findEligiblePromotionalSmsCustomers(eq("Jane"), any(Instant.class), any(Instant.class),
                any(org.springframework.data.domain.Pageable.class));
    }

    @Test
    void previewRejectsMissingAudienceAndCampaignCreationRejectsEmptyEligibleSet() {
        ApiException missingAudience = assertThrows(ApiException.class, () -> service.preview(
                new PromotionalSmsDtos.PreviewRequest(null, null, null)));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, missingAudience.status());

        User admin = customer("admin-1", "+919876543210");
        when(currentUser.require(authentication)).thenReturn(admin);
        when(campaigns.findByIdempotencyKey("retry-safe-key-0001")).thenReturn(Optional.empty());
        when(campaigns.countByCreatedBy_IdAndCreatedAtAfter(eq(admin.getId()), any(Instant.class))).thenReturn(0L);
        when(users.findEligiblePromotionalSmsCustomersByIdIn(List.of("customer-1"))).thenReturn(List.of());
        ApiException noRecipients = assertThrows(ApiException.class, () -> service.create(authentication, request,
                createRequest(List.of("customer-1"), "retry-safe-key-0001")));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, noRecipients.status());
        verify(campaigns, never()).save(any());
    }

    @Test
    void createQueuesEligibleRecipientsAndRepeatedIdempotencyKeyDoesNotCreateAnotherCampaign() {
        User admin = customer("admin-1", "+919876543210");
        admin.setDisplayName("Admin");
        User customer = customer("customer-1", "+919876543210");
        when(campaigns.findByIdempotencyKey("retry-safe-key-0001")).thenReturn(Optional.empty());
        when(currentUser.require(authentication)).thenReturn(admin);
        when(campaigns.countByCreatedBy_IdAndCreatedAtAfter(eq(admin.getId()), any(Instant.class))).thenReturn(0L);
        when(users.findEligiblePromotionalSmsCustomersByIdIn(List.of("customer-1"))).thenReturn(List.of(customer));

        var created = service.create(authentication, request, createRequest(List.of("customer-1"), "retry-safe-key-0001"));

        assertEquals(1, created.recipientCount());
        assertEquals("QUEUED", created.status());
        verify(campaigns).save(any(PromotionalSmsCampaign.class));
        verify(recipients).saveAll(any());
        verify(activityLogs).recordRequest(any(), eq("PROMOTIONAL_SMS_CAMPAIGN_CREATED"),
                eq("Promotional SMS"), any(), eq("SUCCESS"), eq(request));

        PromotionalSmsCampaign existing = new PromotionalSmsCampaign();
        existing.setTitle("Spring offer");
        existing.setContent(properties.getPromotionalTemplateBody());
        existing.setCreatedBy(admin);
        existing.setAudienceSize(1);
        when(campaigns.findByIdempotencyKey("retry-safe-key-0001")).thenReturn(Optional.of(existing));
        service.create(authentication, request, createRequest(List.of("customer-1"), "retry-safe-key-0001"));
        verify(campaigns, org.mockito.Mockito.times(1)).save(any(PromotionalSmsCampaign.class));
    }

    @Test
    void retriesOnlyPersistedFailedRecipients() {
        User admin = customer("admin-1", "+919876543210");
        PromotionalSmsCampaign campaign = new PromotionalSmsCampaign();
        campaign.setTitle("Spring offer");
        campaign.setContent("Offer");
        campaign.setCreatedBy(admin);
        when(currentUser.require(authentication)).thenReturn(admin);
        when(campaigns.findByIdAndChannel("campaign-1", "PROMOTIONAL_SMS")).thenReturn(Optional.of(campaign));
        when(recipients.retryFailed(eq("campaign-1"), any(Instant.class))).thenReturn(2);

        var result = service.retryFailed(authentication, request, "campaign-1");

        assertEquals("QUEUED", result.status());
        verify(recipients).retryFailed(eq("campaign-1"), any(Instant.class));
        verify(activityLogs).recordRequest(any(), eq("PROMOTIONAL_SMS_RETRY_REQUESTED"),
                eq("Promotional SMS"), any(), eq("SUCCESS"), eq(request));
    }

    private PromotionalSmsDtos.CreateRequest createRequest(List<String> ids, String idempotencyKey) {
        return new PromotionalSmsDtos.CreateRequest("Spring offer", "promo-approved-1",
                "SAVE20", ids, null, idempotencyKey);
    }

    private User customer(String id, String phone) {
        User user = new User();
        user.setPhone(phone);
        user.setDisplayName("Customer");
        user.setStatus("ACTIVE");
        user.setPhoneVerifiedAt(Instant.now());
        return user;
    }
}
