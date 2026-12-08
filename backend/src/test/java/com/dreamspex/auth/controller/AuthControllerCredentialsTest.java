package com.dreamspex.auth.controller;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dreamspex.auth.dto.AuthDtos.LoginRequest;
import com.dreamspex.auth.dto.AuthDtos.RegisterRequest;
import com.dreamspex.auth.dto.AuthDtos.RegisterResponse;
import com.dreamspex.auth.dto.AuthDtos.TokenResponse;
import com.dreamspex.auth.service.AuthService;
import org.junit.jupiter.api.Test;
import java.util.Set;

class AuthControllerCredentialsTest {
    @Test
    void customerCredentialEndpointsDelegateToAuthService() {
        AuthService service = mock(AuthService.class);
        AuthController controller = new AuthController(service);
        LoginRequest loginRequest = new LoginRequest("customer@example.com", "StrongPassword123!");
        TokenResponse loginResponse = new TokenResponse("access", "refresh", 3600, null);
        RegisterRequest registerRequest = new RegisterRequest(
                "Customer", "customer@example.com", null, "StrongPassword123!");
        RegisterResponse registerResponse = new RegisterResponse(
                "customer-id", true, Set.of("EMAIL"), "challenge-id");
        when(service.login(loginRequest)).thenReturn(loginResponse);
        when(service.register(registerRequest)).thenReturn(registerResponse);

        assertSame(loginResponse, controller.login(loginRequest));
        assertSame(registerResponse, controller.register(registerRequest));
    }
}
