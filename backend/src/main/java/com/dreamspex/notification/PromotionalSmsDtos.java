package com.dreamspex.notification;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public final class PromotionalSmsDtos {
    private PromotionalSmsDtos() {}

    public record CustomerFilter(@Size(max = 100) String query, String status,
                                 LocalDate fromDate, LocalDate toDate) {}

    public record CustomerRow(String id, String displayName, String email, String phone, Instant createdAt,
                              String status, boolean promotionalSmsOptIn, Instant lastPromotionalSmsAt,
                              boolean promotionalSmsConsentRecorded,
                              long orderCount, boolean eligibleForPromotionalSms,
                              List<String> promotionalSmsIneligibilityReasons) {}

    public record CustomerPage(List<CustomerRow> items, int page, int pageSize, long total, Long eligibleTotal) {}

    public record Template(String id, String body, List<String> variables, boolean configured) {}

    public record PreviewRequest(List<@Size(max = 36) String> customerIds, CustomerFilter filter,
                                 @NotBlank @Size(max = 120) String templateId,
                                 @Pattern(regexp = "^[A-Za-z0-9_-]{1,64}$") String offerCode) {}

    public record Preview(int recipientCount, String messagePreview, Integer estimatedCost,
                          int estimatedSegments) {}

    public record CreateRequest(@NotBlank @Size(max = 180) String campaignName,
                                @NotBlank @Size(max = 120) String templateId,
                                @Pattern(regexp = "^[A-Za-z0-9_-]{1,64}$") String offerCode,
                                @Size(max = 10000) List<@Size(max = 36) String> customerIds,
                                CustomerFilter filter,
                                @NotBlank @Pattern(regexp = "^[a-zA-Z0-9-]{16,64}$") String idempotencyKey) {}

    public record CampaignSummary(String id, String campaignName, String messageContent, String createdBy,
                                  Instant createdAt, int recipientCount, long submittedCount, long sentCount,
                                  long deliveredCount, long failedCount, long pendingCount, long skippedCount,
                                  long retryableFailedCount, long unknownCount, long awaitingDeliveryReportCount,
                                  String status, String templateId, String offerCode, Integer estimatedCost) {}

    public record Recipient(String id, String customerId, String phoneNumber, String status,
                            String submissionStatus, String deliveryStatus, String providerRequestId,
                            String providerMessageId, Integer providerHttpStatus, String failureReason,
                            int attempts, Instant submittedAt, Instant deliveredAt) {}

    public record CampaignDetail(CampaignSummary campaign, List<Recipient> recipients, int page,
                                 int pageSize, long total) {}
}
