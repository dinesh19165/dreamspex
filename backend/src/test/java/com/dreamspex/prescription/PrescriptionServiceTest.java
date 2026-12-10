package com.dreamspex.prescription;
import com.dreamspex.auth.entity.User;
import com.dreamspex.catalog.repository.ProductRepository;
import com.dreamspex.common.ApiException;
import com.dreamspex.notification.NotificationService;
import com.dreamspex.security.CurrentUser;import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.mock.web.MockMultipartFile;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import static com.dreamspex.prescription.PrescriptionDtos.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PrescriptionServiceTest {
    @Mock CurrentUser current;
    @Mock PrescriptionRepository prescriptions;
    @Mock PrescriptionFileRepository files;
    @Mock PrescriptionStorage storage;
    @Mock NotificationService notifications;
    @Mock ProductRepository products;
    @Mock LensOptionRepository lensOptions;
    @Mock LensCategoryRepository lensCategories;

    @Test
    void customerCannotReadAnotherUsersPrescription() {
        User user = new User();
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId(any(), any())).thenReturn(Optional.empty());
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class,
                () -> service.update(new UsernamePasswordAuthenticationToken("u", null), "other",
                        request()));

        assertEquals("PRESCRIPTION_NOT_FOUND", error.code());
    }

    @Test
    void approvedPrescriptionCannotBeEdited() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setStatus("APPROVED");
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId(any(), any())).thenReturn(Optional.of(prescription));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class,
                () -> service.update(new UsernamePasswordAuthenticationToken("u", null), "p1",
                        request()));

        assertEquals("PRESCRIPTION_LOCKED", error.code());
    }

    @Test
    void customerCannotDownloadAnotherUsersDocument() {
        User user = new User();
        when(current.require(any())).thenReturn(user);
        when(files.findByIdAndPrescriptionUserId("private-file", user.getId())).thenReturn(Optional.empty());
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class,
                () -> service.file(new UsernamePasswordAuthenticationToken("u", null), "private-file"));

        assertEquals("FILE_NOT_FOUND", error.code());
    }

    @Test
    void acceptsJpegPngAndPdfSignaturesAndStoresPrivately() throws Exception {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setUser(user);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId(any(), any())).thenReturn(Optional.of(prescription));
        when(storage.store(any())).thenReturn(new PrescriptionStorage.StoredFile("private-key", "checksum", 8));
        when(files.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        service.upload(auth(), "prescription", new MockMultipartFile("file", "rx.jpg", "image/jpeg",
                new byte[]{(byte) 0xff, (byte) 0xd8, (byte) 0xff}));
        service.upload(auth(), "prescription", new MockMultipartFile("file", "rx.png", "image/png",
                new byte[]{(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10}));
        service.upload(auth(), "prescription", new MockMultipartFile("file", "rx.pdf", "application/pdf",
                "%PDF-1".getBytes(java.nio.charset.StandardCharsets.US_ASCII)));

        verify(storage, times(3)).store(any());
    }

    @Test
    void rejectsMismatchedDocumentSignatureBeforeStorage() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setUser(user);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId(any(), any())).thenReturn(Optional.of(prescription));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class, () -> service.upload(auth(), "prescription",
                new MockMultipartFile("file", "rx.png", "image/png", new byte[]{1, 2, 3})));

        assertEquals("INVALID_FILE_CONTENT", error.code());
        verifyNoInteractions(storage);
    }

    @Test
    void rejectsDocumentsLargerThanTenMegabytes() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setUser(user);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId(any(), any())).thenReturn(Optional.of(prescription));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class, () -> service.upload(auth(), "prescription",
                new MockMultipartFile("file", "rx.jpg", "image/jpeg", new byte[10 * 1024 * 1024 + 1])));

        assertEquals("FILE_TOO_LARGE", error.code());
        verifyNoInteractions(storage);
    }

    @Test
    void doesNotConfirmIncompletePrescription() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setStatus("DRAFT");
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId(any(), any())).thenReturn(Optional.of(prescription));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);
        PrescriptionRequest incomplete = new PrescriptionRequest("Patient", null, null, null, null, null,
                null, null, null, null, null, null, null, null, "MANUAL", "NOT_RUN", null, true, null, null);

        ApiException error = assertThrows(ApiException.class, () -> service.update(auth(), "p1", incomplete));

        assertEquals("PRESCRIPTION_INCOMPLETE", error.code());
    }

    @Test
    void doesNotApprovePrescriptionBeforeCustomerConfirmation() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setStatus("DRAFT");
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findById("p1")).thenReturn(Optional.of(prescription));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class, () -> service.review(auth(), "p1",
                new PrescriptionReviewRequest("APPROVED", null)));

        assertEquals("PRESCRIPTION_CONFIRMATION_REQUIRED", error.code());
        verify(prescriptions, never()).save(any());
    }

    @Test
    void extractionDoesNotUseAccountNameAndNeverConfirmsAutomatically() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setUser(user);
        prescription.setPatientName("Account holder");
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(files.findByPrescriptionId("p1")).thenReturn(java.util.List.of(new PrescriptionFile()));
        when(prescriptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        PrescriptionResponse response = service.extract(auth(), "p1",
                new OcrTextRequest("OD SPH -2.00 CYL 0\nOS SPH +1.00 CYL 0\nPD: 62", null));

        assertEquals("", response.patientName());
        assertEquals(new java.math.BigDecimal("62"), response.pd());
        assertFalse(response.customerConfirmed());
        assertTrue(response.missingFields().contains("patientName"));
    }

    @Test
    void createsLensOptionWithNormalizedCodeAndDisplayOrder() {
        when(lensOptions.findByCode("HIGH_INDEX")).thenReturn(Optional.empty());
        when(lensOptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        LensOptionResponse saved = service.saveLensOption(null, lensOptionRequest(" high_index ", new BigDecimal("125.50")));

        assertEquals("HIGH_INDEX", saved.code());
        assertEquals(new BigDecimal("125.50"), saved.additionalCost());
        assertEquals(20, saved.displayOrder());
        assertTrue(saved.available());
    }

    @Test
    void createsMainLensCategoryWithoutARequiredPrice() {
        when(lensCategories.findByNameIgnoreCase("Prescription Glasses")).thenReturn(Optional.empty());
        when(lensCategories.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        LensCategoryResponse saved = service.saveLensCategory(null, new LensCategoryRequest(
                "Prescription Glasses", "Corrective lenses.", null, true, true, 10));

        assertEquals("Prescription Glasses", saved.name());
        assertTrue(saved.active());
        assertTrue(saved.requiresPrescription());
        assertEquals(10, saved.displayOrder());
    }

    @Test
    void editsAndActivatesOrDeactivatesMainLensCategory() {
        LensCategory category = new LensCategory();
        category.setName("Prescription Glasses");
        category.setDescription("Corrective lenses.");
        category.setActive(true);
        category.setRequiresPrescription(true);
        category.setDisplayOrder(10);
        when(lensCategories.findById(category.getId())).thenReturn(Optional.of(category));
        when(lensCategories.findByNameIgnoreCase("Prescription Glasses")).thenReturn(Optional.of(category));
        when(lensCategories.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        LensCategoryResponse deactivated = service.saveLensCategory(category.getId(), new LensCategoryRequest(
                "Prescription Glasses", "Updated description.", null, false, true, 20));
        LensCategoryResponse activated = service.saveLensCategory(category.getId(), new LensCategoryRequest(
                "Prescription Glasses", "Updated description.", null, true, true, 20));

        assertFalse(deactivated.active());
        assertTrue(activated.active());
        assertEquals("Updated description.", activated.description());
        assertEquals(20, activated.displayOrder());
    }

    @Test
    void deletesUnusedMainLensCategory() {
        LensCategory category = new LensCategory();
        when(lensCategories.findById(category.getId())).thenReturn(Optional.of(category));
        when(lensOptions.findAll()).thenReturn(List.of());
        when(prescriptions.existsByLensCategoryId(category.getId())).thenReturn(false);
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        service.deleteLensCategory(category.getId());

        verify(lensCategories).delete(category);
    }

    @Test
    void rejectsDuplicateLensOptionCodes() {
        LensOption existing = new LensOption();
        existing.setCode("BLUE_LIGHT");
        when(lensOptions.findByCode("BLUE_LIGHT")).thenReturn(Optional.of(existing));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class,
                () -> service.saveLensOption(null, lensOptionRequest("BLUE_LIGHT", BigDecimal.TEN)));

        assertEquals("LENS_OPTION_CODE_CONFLICT", error.code());
        verify(lensOptions, never()).save(any());
    }

    @Test
    void updatesLensOptionPriceAvailabilityAndOrder() {
        LensOption existing = new LensOption();
        existing.setCode("BLUE_LIGHT");
        existing.setName("Blue Light");
        existing.setCategory("COATING");
        when(lensOptions.findById(existing.getId())).thenReturn(Optional.of(existing));
        when(lensOptions.findByCode("BLUE_LIGHT")).thenReturn(Optional.of(existing));
        when(lensOptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        LensOptionResponse saved = service.saveLensOption(existing.getId(),
                new LensOptionRequest("BLUE_LIGHT", "Blue Light Protection", "COATING", "Filters blue light.",
                        new BigDecimal("99.00"), null, false, 30));

        assertEquals(new BigDecimal("99.00"), saved.additionalCost());
        assertFalse(saved.available());
        assertEquals(30, saved.displayOrder());
    }

    @Test
    void deletesExistingLensOption() {
        LensOption existing = new LensOption();
        when(lensOptions.findById(existing.getId())).thenReturn(Optional.of(existing));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        service.deleteLensOption(existing.getId());

        verify(lensOptions).delete(existing);
    }

    @Test
    void rejectsNegativeLensOptionPrices() {
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class,
                () -> service.saveLensOption(null, lensOptionRequest("BLUE_LIGHT", new BigDecimal("-0.01"))));

        assertEquals("INVALID_LENS_OPTION_PRICE", error.code());
        verifyNoInteractions(lensOptions);
    }

    @Test
    void rejectsUnknownLensOptionCategories() {
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);
        LensOptionRequest request = new LensOptionRequest("INVALID_OPTION", "Invalid option", "UNKNOWN",
                "Invalid test option", BigDecimal.ZERO, null, true, 0);

        ApiException error = assertThrows(ApiException.class, () -> service.saveLensOption(null, request));

        assertEquals("INVALID_LENS_OPTION_CATEGORY", error.code());
        verifyNoInteractions(lensOptions);
    }

    @Test
    void rejectsDuplicateLensTypeNamesWithinTheSameCategory() {
        LensCategory category = new LensCategory();
        LensOption existing = lensOption("SINGLE_VISION", "TYPE");
        existing.setName("Single Vision");
        existing.setLensCategory(category);
        when(lensCategories.findById(category.getId())).thenReturn(Optional.of(category));
        when(lensOptions.findAllByLensCategory_IdAndNameIgnoreCase(category.getId(), "Single Vision"))
                .thenReturn(List.of(existing));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);
        LensOptionRequest request = new LensOptionRequest("SINGLE_VISION_ALT", "Single Vision", "TYPE",
                "Another single vision type.", BigDecimal.ZERO, null, true, 10,
                null, null, category.getId(), List.of());

        ApiException error = assertThrows(ApiException.class, () -> service.saveLensOption(null, request));

        assertEquals("LENS_TYPE_NAME_CONFLICT", error.code());
        verify(lensOptions, never()).save(any());
    }

    @Test
    void publicLensOptionsAreLoadedFromAvailablePricedOptions() {
        LensOption option = new LensOption();
        option.setCode("SINGLE_VISION");
        option.setName("Single Vision");
        option.setCategory("TYPE");
        option.setBenefits("One prescription power.");
        option.setAdditionalCost(BigDecimal.ZERO);
        option.setAvailable(true);
        LensCategory lensCategory = new LensCategory();
        lensCategory.setActive(true);
        lensCategory.setRequiresPrescription(true);
        option.setLensCategory(lensCategory);
        when(lensOptions.findByAvailableTrueAndAdditionalCostGreaterThanEqualOrderByCategoryAscDisplayOrderAscNameAsc(BigDecimal.ZERO))
                .thenReturn(List.of(option));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        List<LensOptionResponse> options = service.publicLensOptions();

        assertEquals(1, options.size());
        assertEquals("SINGLE_VISION", options.getFirst().code());
        assertEquals(BigDecimal.ZERO, options.getFirst().additionalCost());
    }

    @Test
    void publicLensOptionsOnlyIncludeCoatingsApplicableToTheSelectedCategoryAndType() {
        LensCategory prescriptionCategory = new LensCategory();
        prescriptionCategory.setActive(true);
        prescriptionCategory.setRequiresPrescription(true);
        LensCategory zeroPowerCategory = new LensCategory();
        zeroPowerCategory.setActive(true);
        LensOption prescriptionType = lensOption("SINGLE_VISION", "TYPE");
        prescriptionType.setLensCategory(prescriptionCategory);
        LensOption zeroPowerType = lensOption("ZERO_POWER_SINGLE_VISION", "TYPE");
        zeroPowerType.setLensCategory(zeroPowerCategory);
        LensOption coating = lensOption("BLUE_LIGHT", "COATING");
        LensOptionApplicability applicability = new LensOptionApplicability();
        applicability.setOption(coating);
        applicability.setLensCategory(prescriptionCategory);
        applicability.setLensType(prescriptionType);
        coating.getApplicability().add(applicability);
        when(lensOptions.findByAvailableTrueAndAdditionalCostGreaterThanEqualOrderByCategoryAscDisplayOrderAscNameAsc(BigDecimal.ZERO))
                .thenReturn(List.of(prescriptionType, zeroPowerType, coating));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        List<LensOptionResponse> prescriptionOptions = service.publicLensOptions(
                prescriptionCategory.getId(), prescriptionType.getCode());
        List<LensOptionResponse> zeroPowerOptions = service.publicLensOptions(
                zeroPowerCategory.getId(), zeroPowerType.getCode());

        assertEquals(List.of("SINGLE_VISION", "BLUE_LIGHT"),
                prescriptionOptions.stream().map(LensOptionResponse::code).toList());
        assertEquals(List.of("ZERO_POWER_SINGLE_VISION"),
                zeroPowerOptions.stream().map(LensOptionResponse::code).toList());
    }

    @Test
    void rejectsUnavailableLensOptionSelection() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setCustomerConfirmed(true);
        LensOption option = new LensOption();
        option.setCode("SINGLE_VISION");
        option.setAvailable(false);
        option.setAdditionalCost(BigDecimal.ZERO);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(option));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class,
                () -> service.selectLenses(auth(), "p1", new LensSelectionRequest(List.of("SINGLE_VISION"))));

        assertEquals("LENS_UNAVAILABLE", error.code());
        verify(prescriptions, never()).save(any());
    }

    @Test
    void rejectsUnpricedLensOptionSelection() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setCustomerConfirmed(true);
        LensOption option = new LensOption();
        option.setCode("SINGLE_VISION");
        option.setAvailable(true);
        option.setAdditionalCost(null);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(option));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class,
                () -> service.selectLenses(auth(), "p1", new LensSelectionRequest(List.of("SINGLE_VISION"))));

        assertEquals("LENS_UNAVAILABLE", error.code());
    }

    @Test
    void acceptsPrescriptionRangeBoundariesAndMonocularPdValues() {
        User user = new User();
        when(current.require(any())).thenReturn(user);
        when(prescriptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        PrescriptionResponse response = service.create(auth(), prescriptionRequest(
                new BigDecimal("-15.00"), new BigDecimal("-8.00"), BigDecimal.ZERO,
                new BigDecimal("15.00"), new BigDecimal("6.00"), new BigDecimal("3.50"),
                new BigDecimal("50.00"), new BigDecimal("25.00"), new BigDecimal("25.00")));

        assertEquals(new BigDecimal("-15.00"), response.rightSph());
        assertEquals(new BigDecimal("3.50"), response.leftAdd());
        assertEquals(new BigDecimal("50.00"), response.pd());
    }

    @Test
    void rejectsPrescriptionValuesOutsideRangesOnCreate() {
        User user = new User();
        when(current.require(any())).thenReturn(user);
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class, () -> service.create(auth(), prescriptionRequest(
                new BigDecimal("-15.01"), BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                new BigDecimal("40.00"), null, null)));

        assertEquals("INVALID_PRESCRIPTION_VALUE", error.code());
        verify(prescriptions, never()).save(any());
    }

    @Test
    void acceptsTotalPdBoundariesAndRejectsOutOfRangeCylinderAndPd() {
        User user = new User();
        when(current.require(any())).thenReturn(user);
        when(prescriptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        assertEquals(new BigDecimal("15.00"), service.create(auth(), prescriptionRequest(
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                new BigDecimal("15.00"), null, null)).pd());
        assertEquals(new BigDecimal("40.00"), service.create(auth(), prescriptionRequest(
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                new BigDecimal("40.00"), null, null)).pd());

        ApiException cylinderError = assertThrows(ApiException.class, () -> service.create(auth(), prescriptionRequest(
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO, new BigDecimal("6.01"), BigDecimal.ZERO,
                new BigDecimal("40.00"), null, null)));
        ApiException pdError = assertThrows(ApiException.class, () -> service.create(auth(), prescriptionRequest(
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                new BigDecimal("40.01"), null, null)));

        assertEquals("INVALID_PRESCRIPTION_VALUE", cylinderError.code());
        assertEquals("INVALID_PRESCRIPTION_VALUE", pdError.code());
    }

    @Test
    void allowsExistingLegacyTotalPdToBeSavedUnchanged() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setPd(new BigDecimal("62.00"));
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(prescriptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        PrescriptionResponse response = service.update(auth(), "p1", prescriptionRequest(
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                new BigDecimal("62.00"), null, null));

        assertEquals(new BigDecimal("62.00"), response.pd());
    }

    @Test
    void rejectsAddValuesBetweenZeroAndOne() {
        User user = new User();
        when(current.require(any())).thenReturn(user);
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class, () -> service.create(auth(), prescriptionRequest(
                BigDecimal.ZERO, BigDecimal.ZERO, new BigDecimal("0.50"),
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                new BigDecimal("40.00"), null, null)));

        assertEquals("INVALID_PRESCRIPTION_VALUE", error.code());
    }

    @Test
    void recommendationsIncludeAllConfiguredTypesWhenNeitherEyeHasAdd() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setRightAdd(BigDecimal.ZERO);
        prescription.setLeftAdd(null);
        List<LensOption> options = List.of(
                lensOption("SINGLE_VISION", "TYPE"),
                lensOption("BIFOCAL", "TYPE"),
                lensOption("PROGRESSIVE", "TYPE"),
                lensOption("ANTI_REFLECTIVE", "COATING"),
                lensOption("HIGH_INDEX", "MATERIAL"));
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByAvailableTrueAndAdditionalCostGreaterThanEqualOrderByCategoryAscDisplayOrderAscNameAsc(BigDecimal.ZERO))
                .thenReturn(options);
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        List<LensOptionResponse> recommendations = service.recommendations(auth(), "p1");

        assertEquals(List.of("SINGLE_VISION", "BIFOCAL", "PROGRESSIVE", "ANTI_REFLECTIVE", "HIGH_INDEX"),
                recommendations.stream().map(LensOptionResponse::code).toList());
    }

    @Test
    void recommendationsIncludeConfiguredLensTypesWhenEitherEyeHasAdd() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setRightAdd(BigDecimal.ZERO);
        prescription.setLeftAdd(new BigDecimal("1.00"));
        List<LensOption> options = List.of(
                lensOption("SINGLE_VISION", "TYPE"),
                lensOption("BIFOCAL", "TYPE"),
                lensOption("PROGRESSIVE", "TYPE"));
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByAvailableTrueAndAdditionalCostGreaterThanEqualOrderByCategoryAscDisplayOrderAscNameAsc(BigDecimal.ZERO))
                .thenReturn(options);
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        List<LensOptionResponse> recommendations = service.recommendations(auth(), "p1");

        assertEquals(List.of("SINGLE_VISION", "BIFOCAL", "PROGRESSIVE"),
                recommendations.stream().map(LensOptionResponse::code).toList());
    }

    @Test
    void changingAddRetainsConfiguredSelectedLensTypes() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setSelectedLensCodes("BIFOCAL,BIFOCAL_MODEL,ANTI_REFLECTIVE");
        LensOption bifocal = lensOption("BIFOCAL", "TYPE");
        LensOption model = lensModel("BIFOCAL_MODEL", bifocal);
        LensOption coating = lensOption("ANTI_REFLECTIVE", "COATING");
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("BIFOCAL")).thenReturn(Optional.of(bifocal));
        when(lensOptions.findByCode("BIFOCAL_MODEL")).thenReturn(Optional.of(model));
        when(lensOptions.findByCode("ANTI_REFLECTIVE")).thenReturn(Optional.of(coating));
        when(prescriptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        PrescriptionResponse response = service.update(auth(), "p1", prescriptionRequest(
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                new BigDecimal("40.00"), null, null));

        assertEquals(List.of("BIFOCAL", "BIFOCAL_MODEL", "ANTI_REFLECTIVE"), response.selectedLensCodes());
    }

    @Test
    void allowsConfiguredMultifocalLensSelectionWhenAddIsZero() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setCustomerConfirmed(true);
        prescription.setRightAdd(BigDecimal.ZERO);
        LensOption bifocal = lensOption("BIFOCAL", "TYPE");
        LensOption model = lensModel("BIFOCAL_MODEL", bifocal);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("BIFOCAL")).thenReturn(Optional.of(bifocal));
        when(lensOptions.findByCode("BIFOCAL_MODEL")).thenReturn(Optional.of(model));
        when(prescriptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        PrescriptionResponse response = service.selectLenses(auth(), "p1",
                new LensSelectionRequest(List.of("BIFOCAL", "BIFOCAL_MODEL")));

        assertEquals(List.of("BIFOCAL", "BIFOCAL_MODEL"), response.selectedLensCodes());
        verify(prescriptions).save(prescription);
    }

    @Test
    void rejectsLensModelLinkedToAnotherCategory() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setCustomerConfirmed(true);
        LensOption bifocal = lensOption("BIFOCAL", "TYPE");
        LensOption progressive = lensOption("PROGRESSIVE", "TYPE");
        LensOption model = lensModel("PROGRESSIVE_MODEL", progressive);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("BIFOCAL")).thenReturn(Optional.of(bifocal));
        when(lensOptions.findByCode("PROGRESSIVE_MODEL")).thenReturn(Optional.of(model));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage, notifications, products, lensOptions);

        ApiException error = assertThrows(ApiException.class, () -> service.selectLenses(auth(), "p1",
                new LensSelectionRequest(List.of("BIFOCAL", "PROGRESSIVE_MODEL"))));

        assertEquals("INVALID_LENS_SELECTION", error.code());
        verify(prescriptions, never()).save(any());
    }

    @Test
    void createsChildCategoryUnderSelectedMainCategoryAndLensType() {
        LensOption parent = lensOption("SINGLE_VISION", "TYPE");
        String mainCategoryId = parent.getLensCategory().getId();
        when(lensOptions.findByCode("SINGLE_VISION_BLUE_CUT")).thenReturn(Optional.empty());
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(parent));
        when(lensOptions.findAllByParent_IdAndNameIgnoreCase(parent.getId(), "Blue Cut")).thenReturn(List.of());
        when(lensOptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        LensOptionResponse created = service.saveLensOption(null, new LensOptionRequest(
                "SINGLE_VISION_BLUE_CUT", "Blue Cut", "MODEL", "Blue filtering child category.",
                BigDecimal.ZERO, null, true, 20, "SINGLE_VISION", null, mainCategoryId, List.of()));

        assertEquals("SINGLE_VISION", created.parentCode());
        assertEquals(mainCategoryId, created.lensCategoryId());
        assertEquals("MODEL", created.category());
    }

    @Test
    void rejectsDuplicateChildCategoryNamesWithinTheSameLensType() {
        LensOption parent = lensOption("SINGLE_VISION", "TYPE");
        LensOption existing = lensModel("BLUE_CUT", parent);
        existing.setName("Blue Cut");
        when(lensOptions.findByCode("BLUE_CUT_2")).thenReturn(Optional.empty());
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(parent));
        when(lensOptions.findAllByParent_IdAndNameIgnoreCase(parent.getId(), "Blue Cut"))
                .thenReturn(List.of(existing));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        ApiException error = assertThrows(ApiException.class, () -> service.saveLensOption(null,
                new LensOptionRequest("BLUE_CUT_2", "Blue Cut", "MODEL", "Blue filtering child category.",
                        BigDecimal.ZERO, null, true, 20, "SINGLE_VISION", null,
                        parent.getLensCategory().getId(), List.of())));

        assertEquals("LENS_CHILD_CATEGORY_NAME_CONFLICT", error.code());
    }

    @Test
    void rejectsChildCategoryFromAnotherMainCategory() {
        LensOption parent = lensOption("SINGLE_VISION", "TYPE");
        when(lensOptions.findByCode("BLUE_CUT")).thenReturn(Optional.empty());
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(parent));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        ApiException error = assertThrows(ApiException.class, () -> service.saveLensOption(null,
                new LensOptionRequest("BLUE_CUT", "Blue Cut", "MODEL", "Blue filtering child category.",
                        BigDecimal.ZERO, null, true, 20, "SINGLE_VISION", null,
                        "ZERO_POWER_GLASSES", List.of())));

        assertEquals("LENS_PARENT_CATEGORY_MISMATCH", error.code());
    }

    @Test
    void updatesChildCategoryConfigurationAndStatus() {
        LensOption parent = lensOption("SINGLE_VISION", "TYPE");
        LensOption child = lensModel("SINGLE_VISION_BLUE_CUT", parent);
        child.setName("Blue Cut");
        String mainCategoryId = parent.getLensCategory().getId();
        when(lensOptions.findById(child.getId())).thenReturn(Optional.of(child));
        when(lensOptions.findByCode("SINGLE_VISION_BLUE_CUT")).thenReturn(Optional.of(child));
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(parent));
        when(lensOptions.findAllByParent_IdAndNameIgnoreCase(parent.getId(), "Blue Cut")).thenReturn(List.of(child));
        when(lensOptions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        LensOptionResponse updated = service.saveLensOption(child.getId(), new LensOptionRequest(
                "SINGLE_VISION_BLUE_CUT", "Blue Cut", "MODEL", "Updated description.",
                new BigDecimal("125.00"), 5, false, 40, "SINGLE_VISION", null,
                mainCategoryId, List.of()));

        assertEquals(new BigDecimal("125.00"), updated.additionalCost());
        assertEquals(5, updated.preparationDays());
        assertFalse(updated.available());
        assertEquals(40, updated.displayOrder());
    }

    @Test
    void deletesChildCategoryThroughLensOptionManagement() {
        LensOption child = lensModel("SINGLE_VISION_BLUE_CUT", lensOption("SINGLE_VISION", "TYPE"));
        when(lensOptions.findById(child.getId())).thenReturn(Optional.of(child));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        service.deleteLensOption(child.getId());

        verify(lensOptions).delete(child);
    }

    @Test
    void requiresChildCategoryWhenTheSelectedTypeHasActiveChildren() {
        User user = new User();
        Prescription prescription = new Prescription();
        prescription.setCustomerConfirmed(true);
        LensOption type = lensOption("SINGLE_VISION", "TYPE");
        LensOption child = lensModel("SINGLE_VISION_STANDARD", type);
        when(current.require(any())).thenReturn(user);
        when(prescriptions.findByIdAndUserId("p1", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(type));
        when(lensOptions.findAllByOrderByCategoryAscDisplayOrderAscNameAsc()).thenReturn(List.of(type, child));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        ApiException error = assertThrows(ApiException.class, () -> service.selectLenses(auth(), "p1",
                new LensSelectionRequest(List.of("SINGLE_VISION"))));

        assertEquals("LENS_CHILD_CATEGORY_REQUIRED", error.code());
        verify(prescriptions, never()).save(any());
    }

    @Test
    void customerChildCategoriesAreFilteredByTheSelectedLensType() {
        LensCategory mainCategory = new LensCategory();
        mainCategory.setActive(true);
        LensOption singleVision = lensOption("SINGLE_VISION", "TYPE");
        LensOption bifocal = lensOption("BIFOCAL", "TYPE");
        singleVision.setLensCategory(mainCategory);
        bifocal.setLensCategory(mainCategory);
        LensOption singleChild = lensModel("SINGLE_VISION_STANDARD", singleVision);
        LensOption bifocalChild = lensModel("BIFOCAL_FLAT_TOP", bifocal);
        when(lensOptions.findByAvailableTrueAndAdditionalCostGreaterThanEqualOrderByCategoryAscDisplayOrderAscNameAsc(BigDecimal.ZERO))
                .thenReturn(List.of(singleVision, bifocal, singleChild, bifocalChild));
        PrescriptionService service = new PrescriptionService(current, prescriptions, files, storage,
                notifications, products, lensOptions, lensCategories);

        List<LensOptionResponse> options = service.publicLensOptions(mainCategory.getId(), "SINGLE_VISION");

        assertEquals(List.of("SINGLE_VISION_STANDARD"), options.stream()
                .filter(option -> "MODEL".equals(option.category())).map(LensOptionResponse::code).toList());
    }

    private static LensOption lensOption(String code, String category) {
        LensOption option = new LensOption();
        option.setCode(code);
        option.setName(code);
        option.setCategory(category);
        option.setBenefits("Lens option.");
        option.setAdditionalCost(BigDecimal.ZERO);
        option.setAvailable(true);
        if ("TYPE".equals(category)) {
            LensCategory lensCategory = new LensCategory();
            lensCategory.setActive(true);
            lensCategory.setRequiresPrescription(true);
            option.setLensCategory(lensCategory);
        }
        return option;
    }

    private static LensOption lensModel(String code, LensOption parent) {
        LensOption model = lensOption(code, "MODEL");
        model.setParent(parent);
        return model;
    }

    private static PrescriptionRequest prescriptionRequest(BigDecimal rightSph, BigDecimal rightCyl, BigDecimal rightAdd,
                                                           BigDecimal leftSph, BigDecimal leftCyl, BigDecimal leftAdd,
                                                           BigDecimal pd, BigDecimal rightPd, BigDecimal leftPd) {
        return new PrescriptionRequest("Patient", null, rightSph, rightCyl, 0, rightAdd,
                leftSph, leftCyl, 0, leftAdd, pd, rightPd, leftPd, null,
                "MANUAL", "NOT_RUN", null, false, null, null);
    }

    private static LensOptionRequest lensOptionRequest(String code, BigDecimal price) {
        return new LensOptionRequest(code, "High Index", "MATERIAL", "Thinner lens material.",
                price, null, true, 20);
    }

    private static PrescriptionRequest request() {
        return new PrescriptionRequest("Patient", null, null, null, null, null, null, null, null, null,
                null, null, null, null, "MANUAL", "NOT_RUN", null, false, null, null);
    }

    private static UsernamePasswordAuthenticationToken auth() {
        return new UsernamePasswordAuthenticationToken("u", null);
    }
}
