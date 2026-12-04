package com.dreamspex.prescription;

import jakarta.validation.constraints.*;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class PrescriptionDtos {
    private PrescriptionDtos(){}
    public record PrescriptionRequest(@Size(max=160) String patientName, LocalDate prescriptionDate,
        @DecimalMin("-15.00") @DecimalMax("15.00") @Digits(integer=2, fraction=2) BigDecimal rightSph,
        @DecimalMin("-8.00") @DecimalMax("6.00") @Digits(integer=2, fraction=2) BigDecimal rightCyl,
        @Min(0) @Max(180) Integer rightAxis, @DecimalMin("0.00") @DecimalMax("3.50") @Digits(integer=1, fraction=2) BigDecimal rightAdd,
        @DecimalMin("-15.00") @DecimalMax("15.00") @Digits(integer=2, fraction=2) BigDecimal leftSph,
        @DecimalMin("-8.00") @DecimalMax("6.00") @Digits(integer=2, fraction=2) BigDecimal leftCyl,
        @Min(0) @Max(180) Integer leftAxis, @DecimalMin("0.00") @DecimalMax("3.50") @Digits(integer=1, fraction=2) BigDecimal leftAdd,
        @Digits(integer=3, fraction=2) BigDecimal pd,
        @DecimalMin("15.00") @DecimalMax("40.00") @Digits(integer=2, fraction=2) BigDecimal rightPd,
        @DecimalMin("15.00") @DecimalMax("40.00") @Digits(integer=2, fraction=2) BigDecimal leftPd,
        LocalDate expiryDate, @Pattern(regexp="UPLOAD|MANUAL") String source,
        @Pattern(regexp="NOT_RUN|PROCESSING|COMPLETED|LOW_CONFIDENCE|FAILED") String extractionStatus,
        @DecimalMin("0.00") @DecimalMax("100.00") BigDecimal extractionConfidence,
        boolean customerConfirmed, String productId,
        List<@NotBlank @Pattern(regexp="[A-Z0-9_]{2,64}") String> selectedLensCodes,
        String lensCategoryId) {
        public PrescriptionRequest(String patientName, LocalDate prescriptionDate, BigDecimal rightSph, BigDecimal rightCyl,
                                   Integer rightAxis, BigDecimal rightAdd, BigDecimal leftSph, BigDecimal leftCyl,
                                   Integer leftAxis, BigDecimal leftAdd, BigDecimal pd, BigDecimal rightPd,
                                   BigDecimal leftPd, LocalDate expiryDate, String source, String extractionStatus,
                                   BigDecimal extractionConfidence, boolean customerConfirmed, String productId,
                                   List<String> selectedLensCodes) {
            this(patientName, prescriptionDate, rightSph, rightCyl, rightAxis, rightAdd, leftSph, leftCyl,
                    leftAxis, leftAdd, pd, rightPd, leftPd, expiryDate, source, extractionStatus,
                    extractionConfidence, customerConfirmed, productId, selectedLensCodes, null);
        }
    }
    public record OcrTextRequest(@NotBlank @Size(max=40000) String text,
                                 @DecimalMin("0.00") @DecimalMax("100.00") BigDecimal confidence) {}
    public record LensCategoryRequest(@NotBlank @Size(max=120) String name,
                                      @NotBlank @Size(max=1000) String description,
                                      @Size(max=1000) String imageUrl,
                                      boolean active, boolean requiresPrescription,
                                      @Min(0) @Max(10000) int displayOrder) {}
    public record LensCategoryResponse(String id, String name, String description, String imageUrl,
                                       boolean active, boolean requiresPrescription, int displayOrder) {}
    public record LensOptionApplicabilityRequest(@NotBlank String lensCategoryId, String lensTypeCode) {}
    public record LensOptionRequest(@NotBlank @Pattern(regexp="[A-Z0-9_]{2,64}") String code,
                                    @NotBlank @Size(max=120) String name,
                                    @NotBlank @Pattern(regexp="TYPE|MODEL|COATING|MATERIAL") String category,
                                    @NotBlank @Size(max=1000) String benefits,
                                    @NotNull @DecimalMin("0.00") @Digits(integer=10, fraction=2) BigDecimal additionalCost,
                                    @Min(1) @Max(365) Integer preparationDays,
                                    boolean available,
                                    @Min(0) @Max(10000) int displayOrder,
                                    String parentCode,
                                    @Size(max=1000) String imageUrl,
                                    String lensCategoryId,
                                    List<@Valid LensOptionApplicabilityRequest> applicableTo) {
        public LensOptionRequest(String code, String name, String category, String benefits,
                                 BigDecimal additionalCost, Integer preparationDays,
                                 boolean available, int displayOrder) {
            this(code, name, category, benefits, additionalCost, preparationDays, available, displayOrder,
                    null, null, null, List.of());
        }
        public LensOptionRequest(String code, String name, String category, String benefits,
                                 BigDecimal additionalCost, Integer preparationDays, boolean available,
                                 int displayOrder, String parentCode, String imageUrl) {
            this(code, name, category, benefits, additionalCost, preparationDays, available, displayOrder,
                    parentCode, imageUrl, null, List.of());
        }
    }
    public record LensOptionApplicabilityResponse(String lensCategoryId, String lensTypeCode) {}
    public record LensOptionResponse(String id, String code, String name, String category,
                                     String benefits, BigDecimal additionalCost, Integer preparationDays,
                                     boolean available, int displayOrder, boolean recommended, String recommendationReason,
                                     String parentCode, String imageUrl, String lensCategoryId,
                                     List<LensOptionApplicabilityResponse> applicableTo) {}
    public record LensSelectionRequest(@NotEmpty List<@NotBlank @Pattern(regexp="[A-Z0-9_]{2,64}") String> codes) {}
    public record PrescriptionReviewRequest(@NotBlank @Pattern(regexp="APPROVED|REJECTED") String status,
                                             @Size(max=1000) String reviewNote) {}
    public record PrescriptionResponse(String id,String patientName,LocalDate prescriptionDate,
        BigDecimal rightSph,BigDecimal rightCyl,Integer rightAxis,BigDecimal rightAdd,
        BigDecimal leftSph,BigDecimal leftCyl,Integer leftAxis,BigDecimal leftAdd,BigDecimal pd,
        String status,String reviewNote,List<FileResponse> files, BigDecimal rightPd, BigDecimal leftPd,
        LocalDate expiryDate, String source, String extractionStatus, BigDecimal extractionConfidence,
        boolean customerConfirmed, String productId, String orderId, List<String> selectedLensCodes,
        List<String> missingFields, String lensCategoryId) {}
    public record FileResponse(String id,String originalName,String contentType,long sizeBytes,String checksum){}
    public record PlanRequest(@NotBlank @Size(max=120) String name,@NotBlank @Size(max=1000) String description,
        @NotNull @DecimalMin("0.00") BigDecimal price,@Min(1) @Max(3650) int durationDays,
        List<@NotBlank @Size(max=160) String> perks,String status,
        @NotNull @DecimalMin("0.00") @DecimalMax("100.00") BigDecimal discountPercentage,boolean recommended){}
    public record PlanResponse(String id,String name,String description,BigDecimal price,int durationDays,
                               List<String> perks,String status,BigDecimal discountPercentage,boolean recommended){}
    public record MembershipResponse(String id,String planId,String planName,String status,
                                     java.time.Instant startsAt,java.time.Instant expiresAt){}
    public record NotificationResponse(String id,String type,String title,String message,
                                       java.time.Instant createdAt,java.time.Instant readAt){}
}
