package com.dreamspex.auth.repository;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.dreamspex.auth.entity.CustomerProfile;
import com.dreamspex.auth.entity.Role;
import com.dreamspex.auth.entity.User;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

@DataJpaTest
@ActiveProfiles("test")
class UserRepositoryPromotionalSmsEligibilityTest {
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired CustomerProfileRepository profiles;

    @BeforeEach
    void seedCustomers() {
        Role customerRole = new Role();
        customerRole.setCode("CUSTOMER");
        customerRole.setName("Customer");
        roles.save(customerRole);

        saveCustomer(customerRole, "eligible@example.com", "+919876543210", "ACTIVE", true, true);
        saveCustomer(customerRole, "formatted-phone@example.com", "+91 98765-43210", "ACTIVE", true, true);
        saveCustomer(customerRole, "local-phone@example.com", "9876543214", "ACTIVE", true, true);
        saveCustomer(customerRole, "opted-out@example.com", "+919876543211", "ACTIVE", true, false);
        saveCustomer(customerRole, "unverified@example.com", "+919876543212", "ACTIVE", false, true);
        saveCustomer(customerRole, "suspended@example.com", "+919876543213", "SUSPENDED", true, true);
    }

    @Test
    void selectsActiveConsentedCandidatesBeforePhoneNormalization() {
        List<User> eligible = users.findPromotionalSmsAudienceCandidates(null, null, null, PageRequest.of(0, 25));

        assertEquals(List.of("eligible@example.com", "formatted-phone@example.com", "local-phone@example.com",
                        "unverified@example.com"),
                eligible.stream().map(User::getEmail).sorted().toList());
    }

    private void saveCustomer(Role role, String email, String phone, String status,
                              boolean verified, boolean optedIn) {
        User user = new User();
        user.setEmail(email);
        user.setPhone(phone);
        user.setPasswordHash("test-password-hash");
        user.setDisplayName(email.substring(0, email.indexOf('@')));
        user.setStatus(status);
        if (verified) user.setPhoneVerifiedAt(Instant.now());
        user.getRoles().add(role);
        users.saveAndFlush(user);

        CustomerProfile profile = new CustomerProfile();
        profile.setUser(user);
        profile.setPromotionalSmsOptIn(optedIn);
        profiles.saveAndFlush(profile);
    }
}
