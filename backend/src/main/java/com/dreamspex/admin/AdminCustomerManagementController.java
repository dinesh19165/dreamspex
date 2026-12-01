package com.dreamspex.admin;

import com.dreamspex.notification.PromotionalSmsDtos.CustomerPage;
import java.time.LocalDate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/customer-management")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class AdminCustomerManagementController {
    private final AdminCustomerManagementService service;

    public AdminCustomerManagementController(AdminCustomerManagementService service) { this.service = service; }

    @GetMapping("/customers")
    public CustomerPage customers(@RequestParam(required = false) String q,
                                  @RequestParam(required = false) String status,
                                  @RequestParam(required = false) LocalDate fromDate,
                                  @RequestParam(required = false) LocalDate toDate,
                                  @RequestParam(defaultValue = "0") int page,
                                  @RequestParam(defaultValue = "25") int size) {
        return service.customers(q, status, fromDate, toDate, page, size);
    }
}
