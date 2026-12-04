package com.dreamspex.notification;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface PromotionalSmsRecipientRepository extends JpaRepository<PromotionalSmsRecipient, String> {
    @Query("""
        select r.userId as userId, max(r.submittedAt) as submittedAt
        from PromotionalSmsRecipient r
        where r.submissionStatus = 'SUBMITTED' and r.userId in :userIds
        group by r.userId
        """)
    List<LastPromotionalSms> findLastSubmittedAtByUserIdIn(@Param("userIds") Collection<String> userIds);

    interface LastPromotionalSms {
        String getUserId();
        Instant getSubmittedAt();
    }

    @Query("""
        select r.status as status, count(r) as recipientCount
        from PromotionalSmsRecipient r
        where r.campaignId = :campaignId
        group by r.status
        """)
    List<RecipientStatusCount> countStatusesByCampaignId(@Param("campaignId") String campaignId);

    interface RecipientStatusCount {
        String getStatus();
        long getRecipientCount();
    }

    Page<PromotionalSmsRecipient> findByCampaignIdOrderByCreatedAtAsc(String campaignId, Pageable pageable);
    List<PromotionalSmsRecipient> findTop25ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
            String status, Instant now);
    long countByCampaignIdAndStatusIn(String campaignId, Collection<String> statuses);
    long countByCampaignIdAndSubmissionStatus(String campaignId, String status);
    long countByCampaignIdAndSubmissionStatusAndDeliveryStatus(String campaignId, String submissionStatus,
                                                               String deliveryStatus);
    long countByCampaignIdAndDeliveryStatus(String campaignId, String status);
    long countByCampaignIdAndStatus(String campaignId, String status);
    long countByCampaignIdAndStatusAndAttemptsLessThan(String campaignId, String status, int attempts);

    @Modifying
    @Transactional
    @Query("""
        update PromotionalSmsRecipient r
        set r.status = 'PROCESSING', r.attempts = r.attempts + 1,
            r.nextAttemptAt = :leaseUntil, r.failureReason = null
        where r.id = :id and r.status = 'QUEUED'
        """)
    int claim(@Param("id") String id, @Param("leaseUntil") Instant leaseUntil);

    @Modifying
    @Transactional
    @Query("""
        update PromotionalSmsRecipient r
        set r.status = 'UNKNOWN', r.submissionStatus = 'UNKNOWN',
            r.failureReason = 'Provider submission outcome is unknown after an interrupted request.'
        where r.id = :id and r.status = 'PROCESSING' and r.nextAttemptAt <= :now
        """)
    int markExpiredProcessingUnknown(@Param("id") String id, @Param("now") Instant now);

    @Modifying
    @Transactional
    @Query("""
        update PromotionalSmsRecipient r
        set r.status = 'QUEUED', r.submissionStatus = 'QUEUED', r.deliveryStatus = 'UNKNOWN',
            r.nextAttemptAt = :now, r.failureReason = null, r.providerRequestId = null,
            r.providerMessageId = null, r.providerHttpStatus = null, r.providerResponse = null,
            r.submittedAt = null, r.deliveredAt = null
    where r.campaignId = :campaignId and r.status = 'FAILED' and r.attempts < 3
        """)
    int retryFailed(@Param("campaignId") String campaignId, @Param("now") Instant now);

    List<PromotionalSmsRecipient> findByCampaignIdOrderByCreatedAtAsc(String campaignId);
}
