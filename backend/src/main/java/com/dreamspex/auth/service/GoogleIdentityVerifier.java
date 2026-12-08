package com.dreamspex.auth.service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.jackson2.JacksonFactory;
import com.dreamspex.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.security.GeneralSecurityException;
import java.util.List;

@Component
public class GoogleIdentityVerifier {
    private final String clientId;
    private final GoogleIdTokenVerifier verifier;

    public GoogleIdentityVerifier(
            @Value("${dreamspex.google.client-id:${GOOGLE_CLIENT_ID:}}") String clientId) {
        this.clientId = clientId == null ? "" : clientId.trim();
        this.verifier = this.clientId.isBlank() ? null
                : new GoogleIdTokenVerifier.Builder(new NetHttpTransport(), JacksonFactory.getDefaultInstance())
                        .setAudience(List.of(this.clientId))
                        .build();
    }

    public GoogleIdentity verify(String idToken) {
        if (verifier == null) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "GOOGLE_SIGN_IN_UNAVAILABLE",
                    "Google sign-in is not configured.");
        }

        GoogleIdToken verifiedToken;
        try {
            verifiedToken = verifier.verify(idToken);
        } catch (GeneralSecurityException | IOException error) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "GOOGLE_IDENTITY_UNAVAILABLE",
                    "Google sign-in could not be verified right now.", error);
        }
        if (verifiedToken == null) {
            throw invalidGoogleCredential();
        }

        GoogleIdToken.Payload payload = verifiedToken.getPayload();
        String email = payload.getEmail();
        String subject = payload.getSubject();
        if (subject == null || subject.isBlank() || email == null || email.isBlank()
                || !Boolean.TRUE.equals(payload.getEmailVerified())) {
            throw invalidGoogleCredential();
        }
        String name = payload.get("name") instanceof String value ? value : "";
        String picture = safeGooglePicture(payload.get("picture"));
        return new GoogleIdentity(subject, email, name, picture);
    }

    private String safeGooglePicture(Object claim) {
        if (!(claim instanceof String value) || value.isBlank()) return null;
        try {
            URI uri = URI.create(value);
            String host = uri.getHost();
            return "https".equalsIgnoreCase(uri.getScheme()) && host != null
                    && (host.equals("googleusercontent.com") || host.endsWith(".googleusercontent.com"))
                    ? uri.toString() : null;
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private ApiException invalidGoogleCredential() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_GOOGLE_CREDENTIAL",
                "Google sign-in could not be verified. Please try again.");
    }

    public record GoogleIdentity(String subject, String email, String name, String pictureUrl) {
        public GoogleIdentity(String subject, String email, String name) {
            this(subject, email, name, null);
        }
    }
}
