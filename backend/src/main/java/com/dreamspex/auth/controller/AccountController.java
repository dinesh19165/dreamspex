package com.dreamspex.auth.controller;


import com.dreamspex.auth.service.AccountService;
import com.dreamspex.auth.service.ProfilePhoneVerificationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

import static com.dreamspex.auth.dto.AuthDtos.*;

@RestController
@RequestMapping("/api/v1/me")
@PreAuthorize("hasRole('CUSTOMER')")
public class AccountController {
    private final AccountService service;
    private final ProfilePhoneVerificationService phoneVerification;

    public AccountController(AccountService service, ProfilePhoneVerificationService phoneVerification) {
        this.service = service;
        this.phoneVerification = phoneVerification;
    }

    @GetMapping
    ProfileResponse getProfile(Authentication authentication) { return service.getProfile(authentication); }

    @PatchMapping
    ProfileResponse updateProfile(Authentication authentication, @Valid @RequestBody ProfileUpdateRequest request) {
        return service.updateProfile(authentication, request);
    }

    @PatchMapping("/marketing/whatsapp-consent")
    ProfileResponse updateWhatsappMarketingConsent(Authentication authentication,
                                                     @Valid @RequestBody WhatsappMarketingConsentRequest request) {
        return service.updateWhatsappMarketingConsent(authentication, request.optedIn());
    }

    @PatchMapping("/marketing/promotional-sms-consent")
    ProfileResponse updatePromotionalSmsConsent(Authentication authentication,
                                                  @Valid @RequestBody PromotionalSmsConsentRequest request) {
        return service.updatePromotionalSmsConsent(authentication, request.optedIn());
    }

    @GetMapping("/addresses")
    List<AddressResponse> listAddresses(Authentication authentication) { return service.listAddresses(authentication); }

    @PostMapping("/addresses")
    @ResponseStatus(HttpStatus.CREATED)
    AddressResponse createAddress(Authentication authentication, @Valid @RequestBody AddressRequest request) {
        return service.createAddress(authentication, request);
    }

    @GetMapping("/phone-verification/widget-config")
    RegistrationWidgetConfig phoneVerificationWidgetConfig() {
        return phoneVerification.widgetConfig();
    }

    @PostMapping("/phone-verification")
    @ResponseStatus(HttpStatus.CREATED)
    ProfilePhoneVerificationChallengeResponse startPhoneVerification(
            Authentication authentication, @Valid @RequestBody ProfilePhoneVerificationStartRequest request) {
        return phoneVerification.start(authentication, request);
    }

    @PostMapping("/phone-verification/widget-sent")
    SimpleResponse profilePhoneWidgetSent(Authentication authentication,
                                          @Valid @RequestBody ProfilePhoneWidgetSentRequest request) {
        return new SimpleResponse(phoneVerification.widgetSent(authentication, request));
    }

    @PostMapping("/phone-verification/{challengeId}/resend")
    ProfilePhoneVerificationChallengeResponse resendPhoneVerification(
            Authentication authentication, @PathVariable String challengeId) {
        return phoneVerification.resend(authentication, challengeId);
    }

    @PostMapping("/phone-verification/verify")
    OtpVerificationResponse verifyPhone(Authentication authentication,
                                        @Valid @RequestBody ProfilePhoneWidgetAccessTokenRequest request) {
        return phoneVerification.verify(authentication, request);
    }



    @PatchMapping("/addresses/{id}")
    AddressResponse updateAddress(Authentication authentication, @PathVariable String id,
                                  @Valid @RequestBody AddressRequest request) {
        return service.updateAddress(authentication, id, request);
    }

    @DeleteMapping("/addresses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteAddress(Authentication authentication, @PathVariable String id) {
        service.deleteAddress(authentication, id);
    }
}
