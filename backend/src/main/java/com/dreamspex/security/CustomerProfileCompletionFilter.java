package com.dreamspex.security;

import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.repository.UserRepository;
import com.dreamspex.common.ProblemResponse;
import com.dreamspex.common.RequestIdFilter;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class CustomerProfileCompletionFilter extends OncePerRequestFilter {
    private final UserRepository users;
    private final ObjectMapper objectMapper;

    public CustomerProfileCompletionFilter(UserRepository users, ObjectMapper objectMapper) {
        this.users = users;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            filterChain.doFilter(request, response);
            return;
        }
        User user = users.findById(authentication.getName()).orElse(null);
        if (user == null || !user.isGoogleProfileCompletionRequired() || isAllowed(request)) {
            filterChain.doFilter(request, response);
            return;
        }

        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        Object requestId = request.getAttribute(RequestIdFilter.REQUEST_ID);
        objectMapper.writeValue(response.getOutputStream(), new ProblemResponse(
                "https://api.dreamspex.in/problems/profile_completion_required",
                "Forbidden", HttpServletResponse.SC_FORBIDDEN, "PROFILE_COMPLETION_REQUIRED",
                "Add your mobile number before using customer features.",
                requestId == null ? "unassigned" : requestId.toString(), List.of(),
                Map.of("profileCompletionRequired", true)));
    }

    private boolean isAllowed(HttpServletRequest request) {
        String path = request.getRequestURI();
        String method = request.getMethod();
        if (HttpMethod.OPTIONS.matches(method) || path.startsWith("/api/v1/auth/")
                || path.equals("/api/v1/me")
                || path.startsWith("/api/v1/me/phone-verification/")
                || path.equals("/api/v1/me/phone-verification")) {
            return true;
        }
        if (path.startsWith("/api/v1/delivery/batches/")
                || path.startsWith("/api/v1/payments/webhooks/")
                || path.startsWith("/swagger-ui")
                || path.equals("/swagger-ui.html")
                || path.startsWith("/v3/api-docs")
                || path.equals("/api/health")
                || path.equals("/actuator/health")
                || path.equals("/api/v1/maintenance/status")
                || path.equals("/api/v1/franchise-applications") && HttpMethod.POST.matches(method)) {
            return true;
        }
        if (!HttpMethod.GET.matches(method)) return false;
        return path.startsWith("/api/v1/categories/")
                || path.startsWith("/api/v1/products/")
                || path.startsWith("/api/v1/franchises/")
                || path.equals("/api/v1/offers")
                || path.equals("/api/v1/sitemap.xml")
                || path.startsWith("/api/v1/homepage/")
                || path.startsWith("/api/v1/cms/images/")
                || path.startsWith("/api/v1/cms/videos/")
                || path.startsWith("/api/v1/membership-plans/");
    }
}
