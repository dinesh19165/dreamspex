package com.dreamspex.notification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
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
import org.mockito.ArgumentCaptor;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;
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
        when(users.findPromotionalSmsAudienceCandidatesByIdIn(List.of("customer-1"))).thenReturn(List.of(customer));

        var result = service.preview(new PromotionalSmsDtos.PreviewRequest(
                List.of("customer-1"), null, "promo-approved-1", "SAVE20"));

        assertEquals(1, result.recipientCount());
        assertEquals("DreamSpex offer for Customer: SAVE20", result.messagePreview());
        assertEquals("promo-approved-1", service.templates().get(0).id());
    }

    @Test
    void exposesLegacyMsg91TemplateIdInAdminTemplateListWhenBodyIsConfigured() {
        MockEnvironment environment = new MockEnvironment()
                .withProperty("DREAMSPEX_SMS_MSG91_TEMPLATE_ID", "6b10f3bf1ab1caf25f0dc006");
        properties = new SmsProperties();
        properties.setEnvironment(environment);
        properties.setPromotionalTemplateBody("Approved offer for {{name}}");
        service = new PromotionalSmsCampaignService(campaigns, recipients, users, profiles, properties,
                currentUser, activityLogs);

        var template = service.templates().get(0);

        assertEquals("6b10f3bf1ab1caf25f0dc006", template.id());
        assertTrue(template.configured());
    }

    @Test
    void previewAcceptsAFormattedMobileNumberAndUsesTheSelectedTemplate() {
        properties.setPromotionalTemplatesJson("[{\"id\":\"promo-approved-1\","
                + "\"body\":\"DreamSpex offer for {{name}}: {{offerCode}}\"},"
                + "{\"id\":\"promo-approved-2\",\"body\":\"DreamSpex: New arrivals for {{name}}\"}]");
        User customer = customer("customer-1", "+91 98765-43210");
        when(users.findPromotionalSmsAudienceCandidatesByIdIn(List.of("customer-1"))).thenReturn(List.of(customer));

        var result = service.preview(new PromotionalSmsDtos.PreviewRequest(
                List.of("customer-1"), null, "promo-approved-2", null));

        assertEquals(1, result.recipientCount());
        assertEquals("DreamSpex: New arrivals for Customer", result.messagePreview());
        assertEquals(2, service.templates().size());
        assertEquals("DreamSpex: New arrivals for {{name}}", service.templates().get(1).body());
        assertEquals("promo-approved-2", service.templates().get(1).id());
    }

    @Test
    void filterPreviewUsesSearchDatesAndAccountStatusToResolveEligibleAudience() {
        User customer = customer("customer-1", "+919876543210");
        var filter = new PromotionalSmsDtos.CustomerFilter(
                "Jane", "ACTIVE", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31));
        when(users.findPromotionalSmsAudienceCandidates(eq("Jane"),
                eq(LocalDate.of(2026, 1, 1).atStartOfDay(java.time.ZoneId.of("Asia/Kolkata")).toInstant()),
                eq(LocalDate.of(2026, 2, 1).atStartOfDay(java.time.ZoneId.of("Asia/Kolkata")).toInstant()),
                any(org.springframework.data.domain.Pageable.class))).thenReturn(List.of(customer));

        var result = service.preview(new PromotionalSmsDtos.PreviewRequest(
                null, filter, "promo-approved-1", "SAVE20"));

        assertEquals(1, result.recipientCount());
        verify(users).findPromotionalSmsAudienceCandidates(eq("Jane"), any(Instant.class), any(Instant.class),
                any(org.springframework.data.domain.Pageable.class));
    }

    @Test
    void previewRejectsMissingAudienceAndCampaignCreationRejectsEmptyEligibleSet() {
        ApiException missingAudience = assertThrows(ApiException.class, () -> service.preview(
                new PromotionalSmsDtos.PreviewRequest(null, null, "promo-approved-1", null)));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, missingAudience.status());

        User admin = customer("admin-1", "+919876543210");
        when(currentUser.require(authentication)).thenReturn(admin);
        when(campaigns.findByIdempotencyKey("retry-safe-key-0001")).thenReturn(Optional.empty());
        when(campaigns.countByCreatedBy_IdAndCreatedAtAfter(eq(admin.getId()), any(Instant.class))).thenReturn(0L);
        when(users.findPromotionalSmsAudienceCandidatesByIdIn(List.of("customer-1"))).thenReturn(List.of());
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
        when(users.findPromotionalSmsAudienceCandidatesByIdIn(List.of("customer-1"))).thenReturn(List.of(customer));

        var created = service.create(authentication, request, createRequest(List.of("customer-1"), "retry-safe-key-0001"));

        assertEquals(1, created.recipientCount());
        assertEquals("QUEUED", created.status());
        ArgumentCaptor<PromotionalSmsCampaign> saved = ArgumentCaptor.forClass(PromotionalSmsCampaign.class);
        verify(campaigns).save(saved.capture());
        assertEquals("promo-approved-1", saved.getValue().getTemplateId());
        assertEquals(properties.getPromotionalTemplateBody(), saved.getValue().getContent());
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

    @Test
    void duplicateCustomerIdsAreDeduplicatedBeforeQueueing() {
        User admin = customer("admin-1", "+919876543210");
        User customer = customer("customer-1", "+919876543210");
        when(campaigns.findByIdempotencyKey("retry-safe-key-0001")).thenReturn(Optional.empty());
        when(currentUser.require(authentication)).thenReturn(admin);
        when(campaigns.countByCreatedBy_IdAndCreatedAtAfter(eq(admin.getId()), any(Instant.class))).thenReturn(0L);
        when(users.findPromotionalSmsAudienceCandidatesByIdIn(List.of("customer-1"))).thenReturn(List.of(customer));

        service.create(authentication, request, createRequest(List.of("customer-1", "customer-1"), "retry-safe-key-0001"));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Iterable<PromotionalSmsRecipient>> queued = ArgumentCaptor.forClass(Iterable.class);
        verify(recipients).saveAll(queued.capture());
        assertEquals(1, java.util.stream.StreamSupport.stream(queued.getValue().spliterator(), false).count());
    }

    @Test
    void dispatchReloadUsesTheTemplateIdAndExactBodySavedOnTheCampaign() {
        properties.setPromotionalTemplatesJson(
                "[{\"id\":\"promo-approved-2\",\"body\":\"DreamSpex arrivals for {{name}}\"}]");

        PromotionalSmsCampaign campaign = new PromotionalSmsCampaign();
        campaign.setTemplateId("promo-approved-2");
        campaign.setContent("DreamSpex arrivals for {{name}}");
        PromotionalSmsRecipient recipient = new PromotionalSmsRecipient();
        recipient.setCampaignId(campaign.getId());
        recipient.setPhoneNumber("+919876543210");
        recipient.setStatus("PROCESSING");
        when(recipients.findById(recipient.getId())).thenReturn(Optional.of(recipient));
        when(campaigns.findByIdAndChannel(campaign.getId(), "PROMOTIONAL_SMS")).thenReturn(Optional.of(campaign));

        var delivery = service.loadClaimed(recipient.getId()).orElseThrow();

        assertEquals("promo-approved-2", delivery.templateId());
        assertEquals("DreamSpex arrivals for {{name}}", delivery.templateBody());
    }

    @Test
    void doesNotExposeTemplatesWithUnsupportedVariableNamesAsSelectable() {
        properties.setPromotionalTemplatesJson(
                "[{\"id\":\"promo-approved-2\",\"body\":\"DreamSpex: {{1}}\"}]");

        assertFalse(service.templates().get(0).configured());
    }

    @Test
    void recordsProviderAcceptanceAsSubmittedWithoutClaimingDelivery() {
        PromotionalSmsCampaign campaign = new PromotionalSmsCampaign();
        PromotionalSmsRecipient recipient = new PromotionalSmsRecipient();
        recipient.setCampaignId(campaign.getId());
        recipient.setStatus("PROCESSING");
        when(recipients.findById(recipient.getId())).thenReturn(Optional.of(recipient));
        when(campaigns.findById(campaign.getId())).thenReturn(Optional.of(campaign));
        when(recipients.countStatusesByCampaignId(campaign.getId()))
                .thenReturn(List.of(statusCount("SUBMITTED", 1)));
        when(recipients.countByCampaignIdAndSubmissionStatusAndDeliveryStatus(
                campaign.getId(), "SUBMITTED", "UNKNOWN")).thenReturn(1L);
        Instant submittedAt = Instant.now();
        SmsSubmission submission = new SmsSubmission("MSG91", "366c636e655475526a396163", null, "success", 200,
                "{\"message\":\"366c636e655475526a396163\",\"type\":\"success\"}", submittedAt);

        service.markSubmitted(recipient.getId(), submission);

        assertEquals("ACCEPTED", recipient.getStatus());
        assertEquals("SUBMITTED", recipient.getSubmissionStatus());
        assertEquals("UNKNOWN", recipient.getDeliveryStatus());
        assertEquals("366c636e655475526a396163", recipient.getProviderRequestId());
        assertNull(recipient.getProviderMessageId());
        assertEquals(200, recipient.getProviderHttpStatus());
        assertNull(recipient.getFailureReason());
        assertEquals(submission.responseBody(), recipient.getProviderResponse());
        assertEquals(submittedAt, recipient.getSubmittedAt());
        assertNull(recipient.getDeliveredAt());
        assertEquals("SUBMITTED", campaign.getStatus());
    }

    @Test
    void masksMobileNumbersInCampaignDetails() {
        User admin = customer("admin-1", "+919876543210");
        admin.setDisplayName("Admin");
        PromotionalSmsCampaign campaign = new PromotionalSmsCampaign();
        campaign.setCreatedBy(admin);
        PromotionalSmsRecipient recipient = new PromotionalSmsRecipient();
        recipient.setCampaignId(campaign.getId());
        recipient.setUserId("customer-1");
        recipient.setPhoneNumber("+919876543210");
        when(campaigns.findByIdAndChannel(campaign.getId(), "PROMOTIONAL_SMS")).thenReturn(Optional.of(campaign));
        when(recipients.findByCampaignIdOrderByCreatedAtAsc(
                eq(campaign.getId()), any(org.springframework.data.domain.Pageable.class)))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(recipient)));

        var detail = service.detail(campaign.getId(), 0, 25);

        assertEquals("******3210", detail.recipients().get(0).phoneNumber());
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

    private PromotionalSmsRecipientRepository.RecipientStatusCount statusCount(String status, long count) {
        return new PromotionalSmsRecipientRepository.RecipientStatusCount() {
            @Override
            public String getStatus() { return status; }

            @Override
            public long getRecipientCount() { return count; }
        };
    }
}
