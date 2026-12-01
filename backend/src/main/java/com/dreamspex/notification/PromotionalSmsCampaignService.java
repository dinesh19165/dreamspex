package com.dreamspex.notification;

import com.dreamspex.audit.AdminActivityLogService;
import com.dreamspex.auth.PhoneNumberNormalizer;
import com.dreamspex.auth.entity.CustomerProfile;
import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.CustomerProfileRepository;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.common.ApiException;
import com.dreamspex.security.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static com.dreamspex.notification.PromotionalSmsDtos.*;

@Service
public class PromotionalSmsCampaignService {
    private static final int MAX_RECIPIENTS = 10_000;
    private static final int MAX_RECENT_CAMPAIGNS_PER_MINUTE = 5;
    private static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Kolkata");
    private static final Pattern VARIABLE_PATTERN = Pattern.compile("\\{\\{([A-Za-z][A-Za-z0-9_]*)}}");
    private static final Set<String> SUPPORTED_VARIABLES = Set.of("name", "offerCode");

    private final PromotionalSmsCampaignRepository campaigns;
    private final PromotionalSmsRecipientRepository recipients;
    private final UserRepository users;
    private final CustomerProfileRepository profiles;
    private final SmsProperties properties;
    private final CurrentUser currentUser;
    private final AdminActivityLogService activityLogs;

    public PromotionalSmsCampaignService(PromotionalSmsCampaignRepository campaigns,
                                         PromotionalSmsRecipientRepository recipients,
                                         UserRepository users, CustomerProfileRepository profiles,
                                         SmsProperties properties, CurrentUser currentUser,
                                         AdminActivityLogService activityLogs) {
        this.campaigns = campaigns;
        this.recipients = recipients;
        this.users = users;
        this.profiles = profiles;
        this.properties = properties;
        this.currentUser = currentUser;
        this.activityLogs = activityLogs;
    }

    @Transactional(readOnly = true)
    public Template template() {
        String id = trimmed(properties.getPromotionalTemplateId());
        String body = trimmed(properties.getPromotionalTemplateBody());
        if (id == null || body == null || body.length() > 4000) {
            return new Template(id, body, List.of(), false);
        }
        return new Template(id, body, templateVariables(body), true);
    }

    @Transactional(readOnly = true)
    public Preview preview(PreviewRequest request) {
        Template template = requireTemplate();
        String offerCode = trimmed(request.offerCode());
        if (template.variables().contains("offerCode") && offerCode == null) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "MISSING_TEMPLATE_VARIABLE",
                    "An offer code is required by the selected template.");
        }
        int count = eligibleCustomers(request.customerIds(), request.filter()).size();
        String preview = render(template.body(), "Customer", offerCode);
        return new Preview(count, preview, null, estimateSegments(preview));
    }

    @Transactional
    public CampaignSummary create(Authentication authentication, HttpServletRequest request, CreateRequest payload) {
        Optional<PromotionalSmsCampaign> existing = campaigns.findByIdempotencyKey(payload.idempotencyKey());
        if (existing.isPresent()) return summary(existing.get());

        User actor = currentUser.require(authentication);
        Instant minuteAgo = Instant.now().minusSeconds(60);
        if (campaigns.countByCreatedBy_IdAndCreatedAtAfter(actor.getId(), minuteAgo)
                >= MAX_RECENT_CAMPAIGNS_PER_MINUTE) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "CAMPAIGN_RATE_LIMIT",
                    "Too many promotional SMS campaigns were created. Please wait before trying again.");
        }

        Template template = requireTemplate();
        if (!template.id().equals(payload.templateId())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_SMS_TEMPLATE",
                    "The selected promotional SMS template is not configured.");
        }
        String offerCode = trimmed(payload.offerCode());
        if (template.variables().contains("offerCode") && offerCode == null) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "MISSING_TEMPLATE_VARIABLE",
                    "An offer code is required by the selected template.");
        }
        List<User> eligible = eligibleCustomers(payload.customerIds(), payload.filter());
        if (eligible.isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NO_ELIGIBLE_RECIPIENTS",
                    "No active customers with promotional SMS consent and a verified mobile number matched this selection.");
        }

        PromotionalSmsCampaign campaign = new PromotionalSmsCampaign();
        campaign.setTitle(payload.campaignName().trim());
        campaign.setContent(template.body());
        campaign.setOfferCode(offerCode);
        campaign.setAudienceSize(eligible.size());
        campaign.setCreatedBy(actor);
        campaign.setIdempotencyKey(payload.idempotencyKey());
        campaigns.save(campaign);

        Instant now = Instant.now();
        List<PromotionalSmsRecipient> queue = eligible.stream().map(user -> {
            PromotionalSmsRecipient recipient = new PromotionalSmsRecipient();
            recipient.setCampaignId(campaign.getId());
            recipient.setUserId(user.getId());
            recipient.setPhoneNumber(PhoneNumberNormalizer.normalize(user.getPhone()));
            recipient.setNextAttemptAt(now);
            return recipient;
        }).toList();
        recipients.saveAll(queue);
        activityLogs.recordRequest(AdminActivityLogService.actor(actor), "PROMOTIONAL_SMS_CAMPAIGN_CREATED",
                "Promotional SMS", "Queued campaign " + campaign.getId() + " for "
                        + eligible.size() + " consented customers.", "SUCCESS", request);
        return summary(campaign);
    }

    @Transactional(readOnly = true)
    public List<CampaignSummary> history() {
        return campaigns.findTop100ByChannelOrderByCreatedAtDesc("PROMOTIONAL_SMS")
                .stream().map(this::summary).toList();
    }

    @Transactional(readOnly = true)
    public CampaignDetail detail(String campaignId, int page, int size) {
        if (page < 0 || size < 1 || size > 100) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PAGINATION", "Invalid pagination.");
        }
        PromotionalSmsCampaign campaign = getCampaign(campaignId);
        Page<PromotionalSmsRecipient> result = recipients.findByCampaignIdOrderByCreatedAtAsc(
                campaignId, PageRequest.of(page, size));
        List<Recipient> entries = result.getContent().stream().map(item -> new Recipient(
                item.getId(), item.getUserId(), item.getPhoneNumber(), item.getStatus(),
                item.getProviderMessageId(), item.getFailureReason(), item.getAttempts(), item.getSentAt())).toList();
        return new CampaignDetail(summary(campaign), entries, result.getNumber(), result.getSize(),
                result.getTotalElements());
    }

    @Transactional
    public CampaignSummary retryFailed(Authentication authentication, HttpServletRequest request, String campaignId) {
        User actor = currentUser.require(authentication);
        PromotionalSmsCampaign campaign = getCampaign(campaignId);
        int count = recipients.retryFailed(campaignId, Instant.now());
        if (count == 0) {
            throw new ApiException(HttpStatus.CONFLICT, "NO_RETRYABLE_RECIPIENTS",
                    "This campaign has no failed recipients to retry.");
        }
        campaign.setStatus("QUEUED");
        activityLogs.recordRequest(AdminActivityLogService.actor(actor), "PROMOTIONAL_SMS_RETRY_REQUESTED",
                "Promotional SMS", "Queued " + count + " failed recipients for campaign "
                        + campaignId + " to retry.", "SUCCESS", request);
        return summary(campaign);
    }

    @Transactional
    public List<String> claimReadyBatch() {
        Instant now = Instant.now();
        List<PromotionalSmsRecipient> ready =
                recipients.findTop25ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc("PENDING", now);
        List<String> claimed = new ArrayList<>();
        for (PromotionalSmsRecipient item : ready) {
            if (recipients.claim(item.getId(), now.plusSeconds(600)) == 1) claimed.add(item.getId());
        }
        return claimed;
    }

    @Transactional
    public void recoverExpiredClaims() {
        Instant now = Instant.now();
        recipients.findTop25ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc("PROCESSING", now).forEach(item -> {
            if (recipients.markExpiredProcessingUnknown(item.getId(), now) == 1) {
                refreshCampaignStatus(item.getCampaignId());
            }
        });
    }

    @Transactional(readOnly = true)
    public Optional<Delivery> loadClaimed(String recipientId) {
        return recipients.findById(recipientId)
                .filter(recipient -> "PROCESSING".equals(recipient.getStatus()))
                .flatMap(recipient -> campaigns.findByIdAndChannel(recipient.getCampaignId(), "PROMOTIONAL_SMS")
                        .map(campaign -> new Delivery(recipient.getId(), campaign.getId(),
                                recipient.getPhoneNumber(), properties.getPromotionalTemplateId(),
                                campaign.getOfferCode())));
    }

    @Transactional(readOnly = true)
    public boolean hasCurrentConsent(Delivery delivery) {
        PromotionalSmsRecipient recipient = recipients.findById(delivery.recipientId()).orElse(null);
        if (recipient == null) return false;
        User user = users.findById(recipient.getUserId()).orElse(null);
        if (user == null || !"ACTIVE".equals(user.getStatus()) || user.getDeletedAt() != null
                || user.getPhoneVerifiedAt() == null
                || !delivery.phoneNumber().equals(PhoneNumberNormalizer.normalize(user.getPhone()))) return false;
        CustomerProfile profile = profiles.findByUserId(user.getId()).orElse(null);
        return profile != null && profile.isPromotionalSmsOptIn();
    }

    @Transactional
    public void markSent(String recipientId, String providerMessageId) {
        recipients.findById(recipientId).ifPresent(recipient -> {
            recipient.setStatus("SENT");
            recipient.setProviderMessageId(providerMessageId);
            recipient.setFailureReason(null);
            recipient.setSentAt(Instant.now());
            refreshCampaignStatus(recipient.getCampaignId());
        });
    }

    @Transactional
    public void markFailed(String recipientId, String reason) {
        recipients.findById(recipientId).ifPresent(recipient -> {
            recipient.setStatus("FAILED");
            recipient.setFailureReason(reason.substring(0, Math.min(reason.length(), 500)));
            refreshCampaignStatus(recipient.getCampaignId());
        });
    }

    @Transactional
    public void markUnknown(String recipientId, String reason) {
        recipients.findById(recipientId).ifPresent(recipient -> {
            recipient.setStatus("DELIVERY_UNKNOWN");
            recipient.setFailureReason(reason.substring(0, Math.min(reason.length(), 500)));
            refreshCampaignStatus(recipient.getCampaignId());
        });
    }

    @Transactional
    public void markSkipped(String recipientId) {
        recipients.findById(recipientId).ifPresent(recipient -> {
            recipient.setStatus("SKIPPED");
            recipient.setFailureReason("Customer consent, account, or verified mobile status changed before delivery.");
            refreshCampaignStatus(recipient.getCampaignId());
        });
    }

    @Transactional
    public Map<String, String> variablesFor(Delivery delivery) {
        PromotionalSmsRecipient recipient = recipients.findById(delivery.recipientId())
                .orElseThrow(() -> new IllegalStateException("Campaign recipient was not found."));
        User user = users.findById(recipient.getUserId())
                .orElseThrow(() -> new IllegalStateException("Campaign customer was not found."));
        LinkedHashMap<String, String> variables = new LinkedHashMap<>();
        List<String> usedVariables = templateVariables(properties.getPromotionalTemplateBody());
        if (usedVariables.contains("name")) {
            String name = user.getDisplayName() == null || user.getDisplayName().isBlank()
                    ? "there" : user.getDisplayName().replaceAll("[\\p{Cntrl}]", " ").trim();
            variables.put(properties.getPromotionalNameVariable(), name.substring(0, Math.min(name.length(), 80)));
        }
        if (usedVariables.contains("offerCode")) {
            variables.put(properties.getPromotionalOfferCodeVariable(),
                    delivery.offerCode() == null ? "" : delivery.offerCode());
        }
        return variables;
    }

    private List<User> eligibleCustomers(List<String> customerIds, CustomerFilter filter) {
        if (customerIds != null) {
            if (customerIds.isEmpty() || customerIds.size() > MAX_RECIPIENTS) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_CUSTOMER_SELECTION",
                        "Select between 1 and " + MAX_RECIPIENTS + " customers.");
            }
            return users.findEligiblePromotionalSmsCustomersByIdIn(customerIds.stream().distinct().toList())
                    .stream().filter(this::hasValidIndianNumber).toList();
        }
        if (filter == null) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "MISSING_CUSTOMER_SELECTION",
                    "Select customers or provide an audience filter.");
        }
        validateFilter(filter);
        if (filter.status() != null && !"ACTIVE".equals(filter.status())) return List.of();
        List<User> selected = users.findEligiblePromotionalSmsCustomers(trimmed(filter.query()),
                fromInstant(filter.fromDate()), toExclusive(filter.toDate()), PageRequest.of(0, MAX_RECIPIENTS + 1));
        if (selected.size() > MAX_RECIPIENTS) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "CAMPAIGN_AUDIENCE_TOO_LARGE",
                    "This campaign exceeds the 10,000-recipient batch limit. Narrow the customer filters.");
        }
        return selected.stream().filter(this::hasValidIndianNumber).toList();
    }

    private boolean hasValidIndianNumber(User user) {
        String phone = PhoneNumberNormalizer.normalize(user.getPhone());
        return phone != null && phone.startsWith("+91");
    }

    private Template requireTemplate() {
        Template result = template();
        if (!result.configured() || result.variables().stream().anyMatch(variable -> !SUPPORTED_VARIABLES.contains(variable))) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PROMOTIONAL_TEMPLATE_NOT_CONFIGURED",
                    "An approved promotional DLT template and its body must be configured on the backend.");
        }
        if (!validProviderVariable(properties.getPromotionalNameVariable())
                || !validProviderVariable(properties.getPromotionalOfferCodeVariable())
                || result.variables().contains("name") && result.variables().contains("offerCode")
                && properties.getPromotionalNameVariable().equals(properties.getPromotionalOfferCodeVariable())) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PROMOTIONAL_TEMPLATE_VARIABLES_INVALID",
                    "Promotional MSG91 template variable mappings are invalid.");
        }
        return result;
    }

    private boolean validProviderVariable(String value) {
        return value != null && value.matches("^[A-Za-z][A-Za-z0-9_]{0,20}$");
    }

    private List<String> templateVariables(String body) {
        Matcher matcher = VARIABLE_PATTERN.matcher(body);
        List<String> variables = new ArrayList<>();
        while (matcher.find()) variables.add(matcher.group(1));
        return variables.stream().distinct().toList();
    }

    private String render(String body, String name, String offerCode) {
        return body.replace("{{name}}", name == null ? "Customer" : name)
                .replace("{{offerCode}}", offerCode == null ? "" : offerCode);
    }

    private int estimateSegments(String message) {
        String basic = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
        String extension = "^{}\\[~]|€";
        int units = 0;
        boolean unicode = false;
        for (char character : message.toCharArray()) {
            if (basic.indexOf(character) >= 0) units++;
            else if (extension.indexOf(character) >= 0) units += 2;
            else { unicode = true; break; }
        }
        int singleSegment = unicode ? 70 : 160;
        int multiSegment = unicode ? 67 : 153;
        int messageUnits = unicode ? message.length() : units;
        return messageUnits <= singleSegment ? 1 : (int) Math.ceil((double) messageUnits / multiSegment);
    }

    private void validateFilter(CustomerFilter filter) {
        if (filter.fromDate() != null && filter.toDate() != null && filter.fromDate().isAfter(filter.toDate())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_DATE_RANGE",
                    "The registration start date must not be after the end date.");
        }
        if (filter.status() != null && !Set.of("ACTIVE", "SUSPENDED", "DISABLED").contains(filter.status())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_STATUS", "Invalid customer status.");
        }
    }

    private Instant fromInstant(LocalDate date) {
        return date == null ? null : date.atStartOfDay(BUSINESS_ZONE).toInstant();
    }

    private Instant toExclusive(LocalDate date) {
        return date == null ? null : date.plusDays(1).atStartOfDay(BUSINESS_ZONE).toInstant();
    }

    private CampaignSummary summary(PromotionalSmsCampaign campaign) {
        Map<String, Long> counts = statusCounts(campaign.getId());
        long sent = counts.getOrDefault("SENT", 0L);
        long failed = counts.getOrDefault("FAILED", 0L);
        long pending = counts.getOrDefault("PENDING", 0L) + counts.getOrDefault("PROCESSING", 0L);
        long skipped = counts.getOrDefault("SKIPPED", 0L);
        long retryableFailed = recipients.countByCampaignIdAndStatusAndAttemptsLessThan(
                campaign.getId(), "FAILED", 3);
        long unknown = counts.getOrDefault("DELIVERY_UNKNOWN", 0L);
        return new CampaignSummary(campaign.getId(), campaign.getTitle(),
                render(campaign.getContent(), "Customer", campaign.getOfferCode()),
                campaign.getCreatedBy().getDisplayName(), campaign.getCreatedAt(), campaign.getAudienceSize(),
                sent, failed, pending, skipped, retryableFailed, unknown, campaign.getStatus(),
                properties.getPromotionalTemplateId(),
                campaign.getOfferCode(), null);
    }

    private void refreshCampaignStatus(String campaignId) {
        campaigns.findById(campaignId).ifPresent(campaign -> {
            Map<String, Long> counts = statusCounts(campaignId);
            long pending = counts.getOrDefault("PENDING", 0L) + counts.getOrDefault("PROCESSING", 0L);
            long failed = counts.getOrDefault("FAILED", 0L);
            long unknown = counts.getOrDefault("DELIVERY_UNKNOWN", 0L);
            campaign.setStatus(pending > 0 ? "PROCESSING"
                    : failed > 0 || unknown > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED");
        });
    }

    private Map<String, Long> statusCounts(String campaignId) {
        Map<String, Long> counts = new LinkedHashMap<>();
        recipients.countStatusesByCampaignId(campaignId)
                .forEach(row -> counts.put(row.getStatus(), row.getRecipientCount()));
        return counts;
    }

    private PromotionalSmsCampaign getCampaign(String campaignId) {
        return campaigns.findByIdAndChannel(campaignId, "PROMOTIONAL_SMS")
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CAMPAIGN_NOT_FOUND",
                        "Promotional SMS campaign was not found."));
    }

    private String trimmed(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    public record Delivery(String recipientId, String campaignId, String phoneNumber,
                           String templateId, String offerCode) {}
}
