package com.dreamspex.notification;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import static com.dreamspex.notification.PromotionalSmsDtos.*;

@RestController
@RequestMapping("/api/v1/admin/promotional-sms")
@PreAuthorize("hasRole('SUPER_ADMIN')")
@Validated
public class AdminPromotionalSmsController {
    private final PromotionalSmsCampaignService service;

    public AdminPromotionalSmsController(PromotionalSmsCampaignService service) { this.service = service; }

    @GetMapping("/templates")
    public List<Template> templates() { return List.of(service.template()); }

    @PostMapping("/preview")
    public Preview preview(@Valid @RequestBody PreviewRequest request) { return service.preview(request); }

    @PostMapping("/campaigns")
    @ResponseStatus(HttpStatus.CREATED)
    public CampaignSummary create(Authentication authentication, HttpServletRequest request,
                                  @Valid @RequestBody CreateRequest payload) {
        return service.create(authentication, request, payload);
    }

    @GetMapping("/campaigns")
    public List<CampaignSummary> history() { return service.history(); }

    @GetMapping("/campaigns/{id}")
    public CampaignDetail detail(@PathVariable String id,
                                 @RequestParam(defaultValue = "0") @Min(0) int page,
                                 @RequestParam(defaultValue = "25") @Min(1) @Max(100) int size) {
        return service.detail(id, page, size);
    }

    @PostMapping("/campaigns/{id}/retry-failed")
    public CampaignSummary retry(Authentication authentication, HttpServletRequest request,
                                 @PathVariable String id) {
        return service.retryFailed(authentication, request, id);
    }
}
