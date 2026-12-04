package com.dreamspex.admin;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import com.dreamspex.auth.entity.CustomerProfile;
import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.CustomerProfileRepository;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.notification.PromotionalSmsRecipientRepository;
import com.dreamspex.order.OrderRepository;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

@ExtendWith(MockitoExtension.class)
class AdminCustomerManagementServiceTest {
    @Mock UserRepository users;
    @Mock CustomerProfileRepository profiles;
    @Mock PromotionalSmsRecipientRepository recipients;
    @Mock OrderRepository orders;

    @Test
    void reportsEligibilityForNormalizedIndianNumbersAndCountsEligibleCustomers() {
        User customer = customer("ACTIVE", "+91 98765-43210");
        CustomerProfile profile = profile(customer, true);
        when(users.searchAdminCustomers(eq(null), eq(null), eq(null), eq(null), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(customer), PageRequest.of(0, 25), 1));
        when(profiles.findByUserIdIn(List.of(customer.getId()))).thenReturn(List.of(profile));
        when(users.findPromotionalSmsAudienceCandidates(eq(null), eq(null), eq(null), any(Pageable.class)))
                .thenReturn(List.of(customer));

        var result = service().customers(null, null, null, null, 0, 25);

        assertEquals(1, result.eligibleTotal());
        assertTrue(result.items().get(0).eligibleForPromotionalSms());
        assertTrue(result.items().get(0).promotionalSmsIneligibilityReasons().isEmpty());
    }

    @Test
    void returnsSpecificIneligibilityReasonsForInactiveOptedOutCustomers() {
        User customer = customer("SUSPENDED", "555");
        CustomerProfile profile = profile(customer, false);
        when(users.searchAdminCustomers(eq(null), eq("SUSPENDED"), eq(null), eq(null), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(customer), PageRequest.of(0, 25), 1));
        when(profiles.findByUserIdIn(List.of(customer.getId()))).thenReturn(List.of(profile));

        var result = service().customers(null, "SUSPENDED", null, null, 0, 25);

        var row = result.items().get(0);
        assertFalse(row.eligibleForPromotionalSms());
        assertEquals(List.of(
                "Customer account is not active.",
                "A valid Indian mobile number is required.",
                "Customer has not opted in to promotional SMS."),
                row.promotionalSmsIneligibilityReasons());
        assertEquals(0, result.eligibleTotal());
    }

    private AdminCustomerManagementService service() {
        return new AdminCustomerManagementService(users, profiles, recipients, orders);
    }

    private User customer(String status, String phone) {
        User user = new User();
        user.setStatus(status);
        user.setPhone(phone);
        user.setDisplayName("Customer");
        return user;
    }

    private CustomerProfile profile(User customer, boolean optedIn) {
        CustomerProfile profile = new CustomerProfile();
        profile.setUser(customer);
        profile.setPromotionalSmsOptIn(optedIn);
        return profile;
    }
}
