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
import java.util.HashMap;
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
            recipients.findLastSentAtByUserIdIn(userIds).forEach(row -> lastMessageAt.put(row.getUserId(), row.getSentAt()));
        }
        var rows = result.getContent().stream().map(user -> {
            CustomerProfile profile = profilesByUser.get(user.getId());
            String normalizedPhone = PhoneNumberNormalizer.normalize(user.getPhone());
            boolean eligible = "ACTIVE".equals(user.getStatus()) && user.getPhoneVerifiedAt() != null
                    && normalizedPhone != null && normalizedPhone.startsWith("+91")
                    && profile != null && profile.isPromotionalSmsOptIn();
            return new CustomerRow(user.getId(), user.getDisplayName(), user.getEmail(), user.getPhone(),
                    user.getCreatedAt(), user.getStatus(), profile != null && profile.isPromotionalSmsOptIn(),
                    lastMessageAt.get(user.getId()), orders.countByUserId(user.getId()), eligible);
        }).toList();
        return new CustomerPage(rows, result.getNumber(), result.getSize(), result.getTotalElements());
    }

    private void validateDates(LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_DATE_RANGE",
                    "The registration start date must not be after the end date.");
        }
    }

    private String trim(String value) { return value == null ? null : value.trim(); }
}
