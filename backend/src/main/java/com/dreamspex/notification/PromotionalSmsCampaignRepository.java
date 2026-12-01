package com.dreamspex.notification;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PromotionalSmsCampaignRepository extends JpaRepository<PromotionalSmsCampaign, String> {
    Optional<PromotionalSmsCampaign> findByIdempotencyKey(String idempotencyKey);
    Optional<PromotionalSmsCampaign> findByIdAndChannel(String id, String channel);
    List<PromotionalSmsCampaign> findTop100ByChannelOrderByCreatedAtDesc(String channel);
    long countByCreatedBy_IdAndCreatedAtAfter(String createdById, Instant after);
}
