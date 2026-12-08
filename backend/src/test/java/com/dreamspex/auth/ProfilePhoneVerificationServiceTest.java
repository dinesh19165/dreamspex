package com.dreamspex.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dreamspex.auth.dto.AuthDtos.ProfilePhoneVerificationStartRequest;
import com.dreamspex.auth.dto.AuthDtos.ProfilePhoneWidgetAccessTokenRequest;
import com.dreamspex.auth.entity.OtpChallenge;
import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.OtpChallengeRepository;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.auth.service.ProfilePhoneVerificationService;
import com.dreamspex.auth.service.RegistrationOtpSettingsService;
import com.dreamspex.common.ApiException;
import com.dreamspex.notification.Msg91OtpWidgetClient;
import com.dreamspex.security.CurrentUser;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;

@ExtendWith(MockitoExtension.class)
class ProfilePhoneVerificationServiceTest {
    @Mock CurrentUser currentUser;
    @Mock UserRepository users;
    @Mock OtpChallengeRepository challenges;
    @Mock RegistrationOtpSettingsService otpSettings;
    @Mock Msg91OtpWidgetClient otpWidgetClient;
    private ProfilePhoneVerificationService service;
    private User user;
    private Authentication authentication;

    @BeforeEach
    void setUp() {
        service = new ProfilePhoneVerificationService(currentUser, users, challenges, otpSettings, otpWidgetClient);
        user = new User();
        user.setDisplayName("Customer");
        user.setStatus("ACTIVE");
        authentication = new UsernamePasswordAuthenticationToken("customer-id", null, List.of());
        when(currentUser.require(authentication)).thenReturn(user);
    }

    @Test
    void startCreatesAUserBoundChallengeForTheNormalizedPhone() {
        when(users.findByPhoneAndDeletedAtIsNull("+919876543210")).thenReturn(Optional.empty());
        when(challenges.countByUserIdAndPurposeAndCreatedAtAfter(eq(user.getId()), eq("PROFILE_PHONE_VERIFICATION"), any()))
                .thenReturn(0L);

        var result = service.start(authentication, new ProfilePhoneVerificationStartRequest("+91 98765 43210"));

        ArgumentCaptor<OtpChallenge> challenge = ArgumentCaptor.forClass(OtpChallenge.class);
        verify(challenges).save(challenge.capture());
        assertEquals("+919876543210", result.phone());
        assertNotNull(result.challengeId());
        assertEquals(user.getId(), challenge.getValue().getUserId());
        assertEquals("PROFILE_PHONE_VERIFICATION", challenge.getValue().getPurpose());
        assertEquals("+919876543210", challenge.getValue().getIdentifier());
        assertEquals("SMS", challenge.getValue().getDeliveryChannel());
        assertTrue(challenge.getValue().getExpiresAt().isAfter(Instant.now()));
        assertTrue(challenge.getValue().getProviderRequestId() == null);
    }

    @Test
    void refusesAPhoneOwnedByAnotherAccount() {
        User other = new User();
        other.setStatus("ACTIVE");
        when(users.findByPhoneAndDeletedAtIsNull("+919876543210")).thenReturn(Optional.of(other));

        ApiException error = assertThrows(ApiException.class, () ->
                service.start(authentication, new ProfilePhoneVerificationStartRequest("+919876543210")));

        assertEquals("PHONE_NUMBER_IN_USE", error.code());
        verify(challenges, never()).save(any());
    }

    @Test
    void verifiesAndPersistsOnlyThePhoneReturnedByTheOtpProvider() {
        OtpChallenge challenge = new OtpChallenge();
        String challengeId = challenge.getId();
        challenge.setUserId(user.getId());
        challenge.setIdentifier("+919876543210");
        challenge.setPurpose("PROFILE_PHONE_VERIFICATION");
        challenge.setDeliveryChannel("SMS");
        challenge.setProviderRequestId("provider-request");
        challenge.setExpiresAt(Instant.now().plusSeconds(600));
        when(challenges.findByIdAndPurposeForUpdate(challengeId, "PROFILE_PHONE_VERIFICATION"))
                .thenReturn(Optional.of(challenge));
        when(challenges.findFirstByUserIdAndPurposeAndVerifiedAtIsNullOrderByCreatedAtDesc(
                user.getId(), "PROFILE_PHONE_VERIFICATION")).thenReturn(Optional.of(challenge));
        when(otpWidgetClient.verifyAccessToken("widget-access-token")).thenReturn("+919876543210");
        when(challenges.consumeProfilePhoneWidgetIfValid(
                eq(challengeId), eq(user.getId()), eq("provider-request"), any(Instant.class))).thenReturn(1);
        when(users.findByPhoneAndDeletedAtIsNull("+919876543210")).thenReturn(Optional.empty());

        var result = service.verify(authentication,
                new ProfilePhoneWidgetAccessTokenRequest(challengeId, "widget-access-token"));

        assertTrue(result.success());
        assertEquals("+919876543210", user.getPhone());
        assertNotNull(user.getPhoneVerifiedAt());
        verify(users).save(user);
    }
}
