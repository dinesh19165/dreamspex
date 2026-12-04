package com.dreamspex.admin;

import com.dreamspex.auth.PhoneNumberNormalizer;
import com.dreamspex.auth.entity.CustomerProfile;
import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.CustomerProfileRepository;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.notification.PromotionalSmsDtos.CustomerFilter;
import com.dreamspex.notification.PromotionalSmsDtos.CustomerPage;
import com.dreamspex.notification.PromotionalSmsDtos.CustomerRow;
import com.dreamspex.notification.PromotionalSmsRecipientRepository;
import com.dreamspex.order.OrderRepository;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.dreamspex.common.ApiException;

@Service
public class AdminCustomerManagementService {
    private static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Kolkata");
    private final UserRepository users;
    private final CustomerProfileRepository profiles;
    private final PromotionalSmsRecipientRepository recipients;
    private final OrderRepository orders;

    public AdminCustomerManagementService(UserRepository users, CustomerProfileRepository profiles,
                                          PromotionalSmsRecipientRepository recipients, OrderRepository orders) {
        this.users = users;
        this.profiles = profiles;
        this.recipients = recipients;
        this.orders = orders;
    }

    @Transactional(readOnly = true)
    public CustomerPage customers(String query, String status, LocalDate fromDate, LocalDate toDate,
                                  int page, int size) {
        if (page < 0 || size < 1 || size > 100) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PAGINATION", "Invalid pagination.");
        }
        validateDates(fromDate, toDate);
        if (status != null && !Set.of("ACTIVE", "SUSPENDED", "DISABLED").contains(status)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_STATUS", "Invalid customer status.");
        }
        var pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<User> result = users.searchAdminCustomers(trim(query), status,
                fromDate == null ? null : fromDate.atStartOfDay(BUSINESS_ZONE).toInstant(),
                toDate == null ? null : toDate.plusDays(1).atStartOfDay(BUSINESS_ZONE).toInstant(), pageable);
        var userIds = result.getContent().stream().map(User::getId).toList();
        Map<String, CustomerProfile> profilesByUser = new HashMap<>();
        profiles.findByUserIdIn(userIds).forEach(profile -> profilesByUser.put(profile.getUser().getId(), profile));
        Map<String, java.time.Instant> lastMessageAt = new HashMap<>();
        if (!userIds.isEmpty()) {
            recipients.findLastSubmittedAtByUserIdIn(userIds)
                    .forEach(row -> lastMessageAt.put(row.getUserId(), row.getSubmittedAt()));
        }
        var rows = result.getContent().stream().map(user -> {
            CustomerProfile profile = profilesByUser.get(user.getId());
            List<String> ineligibilityReasons = promotionalSmsIneligibilityReasons(user, profile);
            return new CustomerRow(user.getId(), user.getDisplayName(), user.getEmail(), user.getPhone(),
                    user.getCreatedAt(), user.getStatus(), profile != null && profile.isPromotionalSmsOptIn(),
                    lastMessageAt.get(user.getId()), profile != null, orders.countByUserId(user.getId()),
                    ineligibilityReasons.isEmpty(), ineligibilityReasons);
        }).toList();
        return new CustomerPage(rows, result.getNumber(), result.getSize(), result.getTotalElements(),
                page == 0 ? eligibleCount(query, status, fromDate, toDate) : null);
    }

    private long eligibleCount(String query, String status, LocalDate fromDate, LocalDate toDate) {
        if (status != null && !"ACTIVE".equals(status)) return 0;
        var from = fromDate == null ? null : fromDate.atStartOfDay(BUSINESS_ZONE).toInstant();
        var to = toDate == null ? null : toDate.plusDays(1).atStartOfDay(BUSINESS_ZONE).toInstant();
        int page = 0;
        int batchSize = 500;
        long count = 0;
        List<User> candidates;
        do {
            candidates = users.findPromotionalSmsAudienceCandidates(trim(query), from, to,
                    PageRequest.of(page++, batchSize, Sort.by("id").ascending()));
            count += candidates.stream().filter(user -> validIndianNumber(user.getPhone())).count();
        } while (candidates.size() == batchSize);
        return count;
    }

    private List<String> promotionalSmsIneligibilityReasons(User user, CustomerProfile profile) {
        List<String> reasons = new ArrayList<>();
        if (!"ACTIVE".equals(user.getStatus())) reasons.add("Customer account is not active.");
        if (!validIndianNumber(user.getPhone())) reasons.add("A valid Indian mobile number is required.");
        if (profile == null) {
            reasons.add("Promotional SMS consent has not been recorded.");
        } else if (!profile.isPromotionalSmsOptIn()) {
            reasons.add("Customer has not opted in to promotional SMS.");
        }
        return List.copyOf(reasons);
    }

    private boolean validIndianNumber(String value) {
        String normalized = PhoneNumberNormalizer.normalize(value);
        return normalized != null && normalized.startsWith("+91");
    }

    private void validateDates(LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_DATE_RANGE",
                    "The registration start date must not be after the end date.");
        }
    }

    private String trim(String value) { return value == null ? null : value.trim(); }
}
