package com.dreamspex.auth;

import com.dreamspex.auth.entity.CustomerProfile;
import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.AddressRepository;
import com.dreamspex.auth.repository.CustomerProfileRepository;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.auth.service.AccountService;
import com.dreamspex.security.CurrentUser;
import com.dreamspex.common.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AccountServiceWhatsappConsentTest {
    @Test
    void savesAndReturnsOptInAndWithdrawalWithoutProfileUpdateResettingIt() {
        CurrentUser current = mock(CurrentUser.class);
        UserRepository users = mock(UserRepository.class);
        CustomerProfileRepository profiles = mock(CustomerProfileRepository.class);
        User user = new User();
        user.setDisplayName("Customer");
        when(current.require(any(Authentication.class))).thenReturn(user);
        CustomerProfile profile = new CustomerProfile();
        profile.setUser(user);
        when(profiles.findByUserId(user.getId())).thenReturn(Optional.of(profile));

        AccountService service = new AccountService(current, users, profiles, mock(AddressRepository.class));
        Authentication authentication = mock(Authentication.class);

        var optedIn = service.updateWhatsappMarketingConsent(authentication, true);
        assertTrue(optedIn.whatsappMarketingOptIn());
        assertFalse(optedIn.whatsappMarketingOptOut());
        assertNotNull(optedIn.whatsappConsentAt());
        assertEquals("CUSTOMER_ACCOUNT", optedIn.whatsappConsentSource());
        verify(profiles).save(profile);

        service.updateProfile(authentication, new com.dreamspex.auth.dto.AuthDtos.ProfileUpdateRequest(
                null, null, null, null, null, null));
        assertTrue(profile.isWhatsappMarketingOptIn());
        assertFalse(profile.isWhatsappMarketingOptOut());

        var withdrawn = service.updateWhatsappMarketingConsent(authentication, false);
        assertFalse(withdrawn.whatsappMarketingOptIn());
        assertTrue(withdrawn.whatsappMarketingOptOut());
        assertNotNull(withdrawn.whatsappConsentAt());
        assertEquals("CUSTOMER_ACCOUNT", withdrawn.whatsappConsentSource());
        verify(profiles, times(3)).save(profile);
    }

    @Test
    void updatesAuthenticatedUsersPhoneInE164AndClearsPreviousVerification() {
        CurrentUser current = mock(CurrentUser.class);
        UserRepository users = mock(UserRepository.class);
        CustomerProfileRepository profiles = mock(CustomerProfileRepository.class);
        User user = new User();
        user.setDisplayName("Customer");
        user.setPhone("+919876543210");
        user.setPhoneVerifiedAt(java.time.Instant.now());
        when(current.require(any(Authentication.class))).thenReturn(user);
        when(profiles.findByUserId(user.getId())).thenReturn(Optional.empty());
        when(users.findByPhone("+12025550125")).thenReturn(Optional.empty());

        AccountService service = new AccountService(current, users, profiles, mock(AddressRepository.class));
        var updated = service.updateProfile(mock(Authentication.class),
                new com.dreamspex.auth.dto.AuthDtos.ProfileUpdateRequest(
                        null, null, null, null, null, null, "+12025550125"));

        assertEquals("+12025550125", updated.phone());
        assertNull(user.getPhoneVerifiedAt());
        verify(users).save(user);
    }

    @Test
    void rejectsInvalidOrAlreadyUsedPhoneNumbers() {
        CurrentUser current = mock(CurrentUser.class);
        UserRepository users = mock(UserRepository.class);
        CustomerProfileRepository profiles = mock(CustomerProfileRepository.class);
        User user = new User();
        user.setDisplayName("Customer");
        when(current.require(any(Authentication.class))).thenReturn(user);
        AccountService service = new AccountService(current, users, profiles, mock(AddressRepository.class));

        ApiException invalid = assertThrows(ApiException.class, () -> service.updateProfile(
                mock(Authentication.class), new com.dreamspex.auth.dto.AuthDtos.ProfileUpdateRequest(
                        null, null, null, null, null, null, "123")));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, invalid.status());

        User other = new User();
        when(users.findByPhone("+919876543210")).thenReturn(Optional.of(other));
        ApiException duplicate = assertThrows(ApiException.class, () -> service.updateProfile(
                mock(Authentication.class), new com.dreamspex.auth.dto.AuthDtos.ProfileUpdateRequest(
                        null, null, null, null, null, null, "9876543210")));
        assertEquals(HttpStatus.CONFLICT, duplicate.status());
        verify(users, never()).save(user);
    }
}
