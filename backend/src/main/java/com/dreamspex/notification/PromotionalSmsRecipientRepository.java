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
        select r.userId as userId, max(r.sentAt) as sentAt
        from PromotionalSmsRecipient r
        where r.status = 'SENT' and r.userId in :userIds
        group by r.userId
        """)
    List<LastPromotionalSms> findLastSentAtByUserIdIn(@Param("userIds") Collection<String> userIds);

    interface LastPromotionalSms {
        String getUserId();
        Instant getSentAt();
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
    long countByCampaignIdAndStatus(String campaignId, String status);
    long countByCampaignIdAndStatusAndAttemptsLessThan(String campaignId, String status, int attempts);

    @Modifying
    @Transactional
    @Query("""
        update PromotionalSmsRecipient r
        set r.status = 'PROCESSING', r.attempts = r.attempts + 1,
            r.nextAttemptAt = :leaseUntil, r.failureReason = null
        where r.id = :id and r.status = 'PENDING'
        """)
    int claim(@Param("id") String id, @Param("leaseUntil") Instant leaseUntil);

    @Modifying
    @Transactional
    @Query("""
        update PromotionalSmsRecipient r
        set r.status = 'DELIVERY_UNKNOWN',
            r.failureReason = 'Delivery state unknown after an interrupted provider request.'
        where r.id = :id and r.status = 'PROCESSING' and r.nextAttemptAt <= :now
        """)
    int markExpiredProcessingUnknown(@Param("id") String id, @Param("now") Instant now);

    @Modifying
    @Transactional
    @Query("""
        update PromotionalSmsRecipient r
        set r.status = 'PENDING', r.nextAttemptAt = :now, r.failureReason = null
    where r.campaignId = :campaignId and r.status = 'FAILED' and r.attempts < 3
        """)
    int retryFailed(@Param("campaignId") String campaignId, @Param("now") Instant now);

    List<PromotionalSmsRecipient> findByCampaignIdOrderByCreatedAtAsc(String campaignId);
}
