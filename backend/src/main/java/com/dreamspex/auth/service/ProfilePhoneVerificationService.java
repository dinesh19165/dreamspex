package com.dreamspex.auth.service;

import com.dreamspex.auth.PhoneNumberNormalizer;
import com.dreamspex.auth.dto.AuthDtos.OtpVerificationResponse;
import com.dreamspex.auth.dto.AuthDtos.ProfilePhoneVerificationChallengeResponse;
import com.dreamspex.auth.dto.AuthDtos.ProfilePhoneVerificationStartRequest;
import com.dreamspex.auth.dto.AuthDtos.ProfilePhoneWidgetAccessTokenRequest;
import com.dreamspex.auth.dto.AuthDtos.ProfilePhoneWidgetSentRequest;
import com.dreamspex.auth.dto.AuthDtos.RegistrationWidgetConfig;
import com.dreamspex.auth.entity.OtpChallenge;
import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.OtpChallengeRepository;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.common.ApiException;
import com.dreamspex.notification.Msg91OtpWidgetClient;
import com.dreamspex.security.CurrentUser;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProfilePhoneVerificationService {
    private static final String PURPOSE = "PROFILE_PHONE_VERIFICATION";
    private static final long CHALLENGE_MINUTES = 10;
    private static final long RESEND_COOLDOWN_SECONDS = 30;
    private static final int MAX_RESENDS = 5;
    private static final int MAX_ATTEMPTS = 5;
    private final CurrentUser currentUser;
    private final UserRepository users;
    private final OtpChallengeRepository challenges;
    private final RegistrationOtpSettingsService otpSettings;
    private final Msg91OtpWidgetClient otpWidgetClient;

    public ProfilePhoneVerificationService(CurrentUser currentUser, UserRepository users,
                                           OtpChallengeRepository challenges,
                                           RegistrationOtpSettingsService otpSettings,
                                           Msg91OtpWidgetClient otpWidgetClient) {
        this.currentUser = currentUser;
        this.users = users;
        this.challenges = challenges;
        this.otpSettings = otpSettings;
        this.otpWidgetClient = otpWidgetClient;
    }

    public RegistrationWidgetConfig widgetConfig() {
        return otpSettings.widgetConfig();
    }

    @Transactional
    public ProfilePhoneVerificationChallengeResponse start(
            Authentication authentication, ProfilePhoneVerificationStartRequest request) {
        User user = currentUser.require(authentication);
        String phone = PhoneNumberNormalizer.normalize(request.phone());
        if (phone == null) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PHONE_NUMBER",
                    "Enter a valid phone number with its country code.");
        }
        if (phone.equals(user.getPhone()) && user.getPhoneVerifiedAt() != null) {
            return new ProfilePhoneVerificationChallengeResponse(null, phone, true);
        }
        users.findByPhoneAndDeletedAtIsNull(phone).filter(existing -> !existing.getId().equals(user.getId()))
                .ifPresent(existing -> {
                    throw new ApiException(HttpStatus.CONFLICT, "PHONE_NUMBER_IN_USE",
                            "This phone number is already associated with another account.");
                });
        if (challenges.countByUserIdAndPurposeAndCreatedAtAfter(
                user.getId(), PURPOSE, Instant.now().minus(10, ChronoUnit.MINUTES)) >= 3) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OTP_REQUEST_LIMIT",
                    "Too many verification requests. Please try again later.");
        }
        otpSettings.widgetConfig();

        Instant now = Instant.now();
        challenges.expirePendingByUserIdAndPurpose(user.getId(), PURPOSE, now);
        OtpChallenge challenge = new OtpChallenge();
        challenge.setUserId(user.getId());
        challenge.setIdentifier(phone);
        challenge.setPurpose(PURPOSE);
        challenge.setDeliveryChannel("SMS");
        challenge.setExpiresAt(now.plus(CHALLENGE_MINUTES, ChronoUnit.MINUTES));
        challenge.setUpdatedAt(now);
        challenges.save(challenge);
        return new ProfilePhoneVerificationChallengeResponse(challenge.getId(), phone, false);
    }

    @Transactional
    public boolean widgetSent(Authentication authentication, ProfilePhoneWidgetSentRequest request) {
        User user = currentUser.require(authentication);
        OtpChallenge challenge = challenges.findByIdAndPurpose(request.challengeId(), PURPOSE).orElse(null);
        if (!isCurrentChallenge(user, challenge)) return false;
        Instant now = Instant.now();
        if (!challenge.getExpiresAt().isAfter(now) || challenge.getAttempts() >= MAX_ATTEMPTS) return false;
        if (request.requestId().equals(challenge.getProviderRequestId())) return true;
        if (challenge.getProviderRequestId() != null && challenge.getResendCount() == 0) return false;
        challenge.setProviderRequestId(request.requestId().trim());
        challenge.setLastSentAt(now);
        challenge.setExpiresAt(now.plus(CHALLENGE_MINUTES, ChronoUnit.MINUTES));
        challenge.setUpdatedAt(now);
        challenges.save(challenge);
        return true;
    }

    @Transactional
    public ProfilePhoneVerificationChallengeResponse resend(
            Authentication authentication, String challengeId) {
        User user = currentUser.require(authentication);
        OtpChallenge challenge = challenges.findByIdAndPurposeForUpdate(challengeId, PURPOSE)
                .orElseThrow(ProfilePhoneVerificationService::expiredChallenge);
        if (!isCurrentChallenge(user, challenge)) throw expiredChallenge();
        Instant now = Instant.now();
        if (!challenge.getExpiresAt().isAfter(now) || challenge.getAttempts() >= MAX_ATTEMPTS) {
            throw expiredChallenge();
        }
        if (challenge.getResendCount() >= MAX_RESENDS) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OTP_RESEND_LIMIT",
                    "The verification code resend limit has been reached.");
        }
        if (challenge.getLastSentAt() == null
                || challenge.getLastSentAt().plusSeconds(RESEND_COOLDOWN_SECONDS).isAfter(now)) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OTP_RESEND_COOLDOWN",
                    "Wait before requesting another verification code.");
        }
        challenge.setResendCount(challenge.getResendCount() + 1);
        challenge.setProviderRequestId(null);
        challenge.setExpiresAt(now.plus(CHALLENGE_MINUTES, ChronoUnit.MINUTES));
        challenge.setUpdatedAt(now);
        challenges.save(challenge);
        return new ProfilePhoneVerificationChallengeResponse(challenge.getId(), challenge.getIdentifier(), false);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public OtpVerificationResponse verify(Authentication authentication,
                                          ProfilePhoneWidgetAccessTokenRequest request) {
        User user = currentUser.require(authentication);
        OtpChallenge challenge = challenges.findByIdAndPurposeForUpdate(request.challengeId(), PURPOSE)
                .orElseThrow(ProfilePhoneVerificationService::expiredChallenge);
        if (!isCurrentChallenge(user, challenge)) throw expiredChallenge();
        if (challenge.getVerifiedAt() != null && challenge.getIdentifier().equals(user.getPhone())
                && user.getPhoneVerifiedAt() != null) {
            return new OtpVerificationResponse(true, "PHONE_VERIFIED", "Mobile number is already verified.");
        }
        Instant now = Instant.now();
        if (!challenge.getExpiresAt().isAfter(now) || challenge.getAttempts() >= MAX_ATTEMPTS
                || challenge.getProviderRequestId() == null || challenge.getProviderRequestId().isBlank()) {
            throw expiredChallenge();
        }

        String verifiedPhone;
        try {
            verifiedPhone = PhoneNumberNormalizer.normalize(otpWidgetClient.verifyAccessToken(request.accessToken()));
        } catch (Msg91OtpWidgetClient.InvalidAccessTokenException exception) {
            challenges.incrementAttempts(challenge.getId(), now);
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_OTP",
                    "The verification code is invalid or expired.");
        } catch (Msg91OtpWidgetClient.AlreadyVerifiedException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_OTP",
                    "This verification code has already been used.");
        } catch (Msg91OtpWidgetClient.ProviderException | Msg91OtpWidgetClient.AuthenticationFailureException exception) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "OTP_PROVIDER_UNAVAILABLE",
                    "Mobile verification is temporarily unavailable. Please try again.");
        }
        if (!challenge.getIdentifier().equals(verifiedPhone)) {
            challenges.incrementAttempts(challenge.getId(), now);
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_OTP",
                    "The verification code does not match the mobile number.");
        }
        if (challenges.consumeProfilePhoneWidgetIfValid(challenge.getId(), user.getId(),
                challenge.getProviderRequestId(), now) != 1) {
            throw expiredChallenge();
        }

        users.findByPhoneAndDeletedAtIsNull(verifiedPhone).filter(existing -> !existing.getId().equals(user.getId()))
                .ifPresent(existing -> {
                    throw new ApiException(HttpStatus.CONFLICT, "PHONE_NUMBER_IN_USE",
                            "This phone number is already associated with another account.");
                });
        user.setPhone(verifiedPhone);
        user.setPhoneVerifiedAt(now);
        users.save(user);
        return new OtpVerificationResponse(true, "PHONE_VERIFIED", "Mobile number verified successfully.");
    }

    private boolean isCurrentChallenge(User user, OtpChallenge challenge) {
        if (challenge == null || !user.getId().equals(challenge.getUserId())) return false;
        return challenges.findFirstByUserIdAndPurposeAndVerifiedAtIsNullOrderByCreatedAtDesc(
                        user.getId(), PURPOSE)
                .map(latest -> latest.getId().equals(challenge.getId())).orElse(false);
    }

    private static ApiException expiredChallenge() {
        return new ApiException(HttpStatus.BAD_REQUEST, "OTP_CHALLENGE_EXPIRED",
                "The verification challenge is invalid or expired. Please request a new code.");
    }
}
