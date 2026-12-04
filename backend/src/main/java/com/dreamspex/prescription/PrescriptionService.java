package com.dreamspex.prescription;
import com.dreamspex.auth.entity.User;
import com.dreamspex.catalog.entity.Product;
import com.dreamspex.catalog.repository.ProductRepository;
import com.dreamspex.common.ApiException;
import com.dreamspex.notification.NotificationService;
import com.dreamspex.security.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import static com.dreamspex.prescription.PrescriptionDtos.*;

@Service
public class PrescriptionService {
    private final CurrentUser current;
    private final PrescriptionRepository prescriptions;
    private final PrescriptionFileRepository files;
    private final PrescriptionStorage storage;
    private final NotificationService notifications;
    private final ProductRepository products;
    private final LensOptionRepository lensOptions;
    private final LensCategoryRepository lensCategories;
    private final PrescriptionExtractionService extraction = new PrescriptionExtractionService();

    @org.springframework.beans.factory.annotation.Autowired
    public PrescriptionService(CurrentUser current, PrescriptionRepository prescriptions, PrescriptionFileRepository files,
                               PrescriptionStorage storage, NotificationService notifications,
                               ProductRepository products, LensOptionRepository lensOptions,
                               LensCategoryRepository lensCategories) {
        this.current=current; this.prescriptions=prescriptions; this.files=files; this.storage=storage;
        this.notifications=notifications; this.products=products; this.lensOptions=lensOptions; this.lensCategories=lensCategories;
    }

    public PrescriptionService(CurrentUser current, PrescriptionRepository prescriptions, PrescriptionFileRepository files,
                               PrescriptionStorage storage, NotificationService notifications,
                               ProductRepository products, LensOptionRepository lensOptions) {
        this(current, prescriptions, files, storage, notifications, products, lensOptions, null);
    }

    @Transactional(readOnly=true)
    public List<PrescriptionResponse> list(org.springframework.security.core.Authentication auth, String productId) {
        return prescriptions.findByUserIdOrderByCreatedAtDesc(current.require(auth).getId()).stream()
                .filter(p -> productId == null || p.getProduct() != null && productId.equals(p.getProduct().getId()))
                .map(this::response).toList();
    }
    @Transactional
    public PrescriptionResponse create(org.springframework.security.core.Authentication auth, PrescriptionRequest request) {
        User user=current.require(auth); Prescription p=new Prescription(); p.setUser(user); copy(request,p);
        Prescription saved=prescriptions.save(p);
        return response(saved);
    }
    @Transactional(readOnly=true)
    public PrescriptionResponse get(org.springframework.security.core.Authentication auth, String id) {
        return response(owned(auth, id));
    }
    @Transactional
    public PrescriptionResponse update(org.springframework.security.core.Authentication auth,String id,PrescriptionRequest request) {
        Prescription p=owned(auth,id);
        if ("APPROVED".equals(p.getStatus())) throw new ApiException(HttpStatus.CONFLICT,"PRESCRIPTION_LOCKED","Approved prescriptions cannot be edited.");
        copy(request,p);
        if (request.customerConfirmed()) {
            validateForConfirmation(p);
            p.setCustomerConfirmed(true);
            p.setStatus("PENDING_REVIEW");
            notifications.create(p.getUser(),"PRESCRIPTION_CREATED","Prescription submitted","Your prescription was submitted for review.");
        } else {
            p.setCustomerConfirmed(false);
            p.setStatus("DRAFT");
        }
        p.setReviewNote(null);
        return response(prescriptions.save(p));
    }
    @Transactional
    public void delete(org.springframework.security.core.Authentication auth,String id) {
        Prescription p=owned(auth,id);
        if ("APPROVED".equals(p.getStatus())) throw new ApiException(HttpStatus.CONFLICT,"PRESCRIPTION_LOCKED","Approved prescriptions cannot be deleted.");
        prescriptions.delete(p);
    }
    @Transactional
    public FileResponse upload(org.springframework.security.core.Authentication auth,String id,MultipartFile file) {
        Prescription p=owned(auth,id); validateFile(file);
        try {
            validateFileSignature(file.getBytes(), file.getContentType());
            PrescriptionStorage.StoredFile stored=storage.store(file); PrescriptionFile record=new PrescriptionFile();
            record.setPrescription(p); record.setOriginalName(safeFilename(file.getOriginalFilename())); record.setStorageKey(stored.storageKey());
            record.setContentType(file.getContentType()); record.setSizeBytes(stored.sizeBytes()); record.setChecksum(stored.checksum());
            PrescriptionFile saved=files.save(record); notifications.create(p.getUser(),"PRESCRIPTION_FILE_UPLOADED","Prescription file uploaded","A prescription file was added to your prescription."); return fileResponse(saved);
        } catch(IOException e) { throw new ApiException(HttpStatus.BAD_GATEWAY,"FILE_STORAGE_ERROR","Prescription file could not be stored."); }
    }
    @Transactional
    public PrescriptionResponse extract(org.springframework.security.core.Authentication auth, String id, OcrTextRequest request) {
        Prescription p=owned(auth,id);
        if (files.findByPrescriptionId(id).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"PRESCRIPTION_FILE_REQUIRED","Upload a prescription document before extraction.");
        }
        PrescriptionExtractionService.PrescriptionExtraction result = extraction.extract(request.text(), request.confidence());
        p.setSource("UPLOAD"); p.setExtractionStatus(result.status()); p.setExtractionConfidence(result.confidence());
        p.setCustomerConfirmed(false);
        p.setPatientName(result.patientName() == null ? "" : result.patientName());
        p.setRightSph(result.rightSph()); p.setRightCyl(result.rightCyl()); p.setRightAxis(result.rightAxis()); p.setRightAdd(result.rightAdd());
        p.setLeftSph(result.leftSph()); p.setLeftCyl(result.leftCyl()); p.setLeftAxis(result.leftAxis()); p.setLeftAdd(result.leftAdd());
        p.setPd(result.pd()); p.setRightPd(result.rightPd()); p.setLeftPd(result.leftPd());
        p.setPrescriptionDate(result.prescriptionDate()); p.setExpiryDate(result.expiryDate());
        return response(prescriptions.save(p));
    }
    @Transactional(readOnly=true)
    public List<LensOptionResponse> recommendations(org.springframework.security.core.Authentication auth, String id) {
        return recommendations(auth, id, null);
    }
    @Transactional(readOnly=true)
    public List<LensOptionResponse> recommendations(org.springframework.security.core.Authentication auth, String id,
                                                     String lensTypeCode) {
        Prescription p=owned(auth,id);
        boolean addPresent = positive(p.getRightAdd()) || positive(p.getLeftAdd());
        boolean highPower = maxAbs(p.getRightSph(), p.getLeftSph(), p.getRightCyl(), p.getLeftCyl())
                .compareTo(BigDecimal.valueOf(4)) >= 0;
        List<LensOption> availableOptions = publicOptions(p.getLensCategory() == null ? null : p.getLensCategory().getId(), lensTypeCode);
        List<LensOption> availableTypes = availableOptions.stream()
                .filter(option -> "TYPE".equals(option.getCategory()))
                .toList();
        String recommendedTypeCode = availableTypes.isEmpty() ? null : availableTypes.get(0).getCode();
        return availableOptions.stream()
                .map(option -> {
                    boolean recommended = "TYPE".equals(option.getCategory())
                            ? option.getCode().equals(recommendedTypeCode)
                            : isRecommended(option.getCode(), addPresent, highPower);
                    return lensResponse(option, recommended, recommended ? recommendationReason(option.getCode()) : null);
                }).toList();
    }
    @Transactional
    public PrescriptionResponse selectLenses(org.springframework.security.core.Authentication auth, String id, LensSelectionRequest request) {
        Prescription p=owned(auth,id);
        if (!p.isCustomerConfirmed()) throw new ApiException(HttpStatus.CONFLICT,"PRESCRIPTION_CONFIRMATION_REQUIRED","Confirm the prescription values before selecting lenses.");
        List<String> codes = request.codes().stream().map(code -> code.trim().toUpperCase(Locale.ROOT)).distinct().toList();
        if (codes.size() != request.codes().size()) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_LENS_SELECTION","Lens options must not be repeated.");
        List<LensOption> selected = codes.stream().map(code -> lensOptions.findByCode(code)
                .filter(this::isCustomerAvailable)
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT,"LENS_UNAVAILABLE","One or more selected lens options are unavailable."))).toList();
        validateCategoryAndModel(selected);
        LensOption selectedType = selected.stream().filter(option -> "TYPE".equals(option.getCategory())).findFirst().orElseThrow();
        if (p.getLensCategory() != null && (selectedType.getLensCategory() == null
                || !p.getLensCategory().getId().equals(selectedType.getLensCategory().getId()))) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_CATEGORY_MISMATCH",
                    "The selected lens type does not belong to this prescription category.");
        }
        validateApplicability(selected, selectedType);
        p.setSelectedLensCodes(String.join(",", codes));
        return response(prescriptions.save(p));
    }
    @Transactional(readOnly=true)
    public List<LensOptionResponse> adminLensOptions() {
        return lensOptions.findAllByOrderByCategoryAscDisplayOrderAscNameAsc().stream()
                .map(option -> lensResponse(option, false, null)).toList();
    }
    @Transactional(readOnly=true)
    public List<LensCategoryResponse> adminLensCategories() {
        return requireLensCategories().findAllByOrderByDisplayOrderAscNameAsc().stream()
                .map(this::lensCategoryResponse).toList();
    }
    @Transactional(readOnly=true)
    public List<LensCategoryResponse> publicLensCategories() {
        return requireLensCategories().findByActiveTrueOrderByDisplayOrderAscNameAsc().stream()
                .map(this::lensCategoryResponse).toList();
    }
    @Transactional
    public LensCategoryResponse saveLensCategory(String id, LensCategoryRequest request) {
        LensCategoryRepository repository = requireLensCategories();
        LensCategory category = id == null ? new LensCategory() : repository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND,"LENS_CATEGORY_NOT_FOUND","Lens category was not found."));
        repository.findByNameIgnoreCase(request.name().trim())
                .filter(existing -> !existing.getId().equals(category.getId()))
                .ifPresent(existing -> { throw new ApiException(HttpStatus.CONFLICT,"LENS_CATEGORY_NAME_CONFLICT",
                        "A lens category with this name already exists."); });
        if (id != null && category.isRequiresPrescription() != request.requiresPrescription()
                && prescriptions.existsByLensCategoryId(category.getId())) {
            throw new ApiException(HttpStatus.CONFLICT,"LENS_CATEGORY_IN_USE",
                    "Prescription requirements cannot change while prescriptions use this category.");
        }
        category.setName(request.name().trim());
        category.setDescription(request.description().trim());
        category.setImageUrl(request.imageUrl() == null || request.imageUrl().isBlank() ? null : request.imageUrl().trim());
        category.setActive(request.active());
        category.setRequiresPrescription(request.requiresPrescription());
        category.setDisplayOrder(request.displayOrder());
        return lensCategoryResponse(repository.save(category));
    }
    @Transactional
    public void deleteLensCategory(String id) {
        LensCategory category = requireLensCategories().findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND,"LENS_CATEGORY_NOT_FOUND","Lens category was not found."));
        boolean referencedByOptions = lensOptions.findAll().stream().anyMatch(option ->
                option.getLensCategory() != null && id.equals(option.getLensCategory().getId())
                        || option.getApplicability().stream()
                        .anyMatch(mapping -> id.equals(mapping.getLensCategory().getId())));
        if (referencedByOptions || prescriptions.existsByLensCategoryId(id)) {
            throw new ApiException(HttpStatus.CONFLICT,"LENS_CATEGORY_IN_USE",
                    "This lens category is used by lens options or prescriptions and cannot be deleted.");
        }
        requireLensCategories().delete(category);
    }
    @Transactional(readOnly=true)
    public List<LensOptionResponse> publicLensOptions() {
        return publicOptions().stream()
                .map(option -> lensResponse(option, false, null)).toList();
    }
    @Transactional(readOnly=true)
    public List<LensOptionResponse> publicLensOptions(String lensCategoryId, String lensTypeCode) {
        return publicOptions(lensCategoryId, lensTypeCode).stream()
                .map(option -> lensResponse(option, false, null)).toList();
    }
    @Transactional
    public LensOptionResponse saveLensOption(String id, LensOptionRequest request) {
        validateLensOptionRequest(request);
        LensOption option = id == null ? new LensOption() : lensOptions.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND,"LENS_OPTION_NOT_FOUND","Lens option was not found."));
        String code = request.code().trim().toUpperCase(Locale.ROOT);
        lensOptions.findByCode(code).filter(existing -> !existing.getId().equals(option.getId())).ifPresent(existing -> {
            throw new ApiException(HttpStatus.CONFLICT,"LENS_OPTION_CODE_CONFLICT","A lens option with this code already exists.");
        });
        LensOption parent = null;
        LensCategory lensCategory = null;
        String optionCategory = request.category().trim().toUpperCase(Locale.ROOT);
        if ("TYPE".equals(optionCategory)) {
            if (request.lensCategoryId() == null || request.lensCategoryId().isBlank()) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_CATEGORY_REQUIRED",
                        "Select a parent lens category for this lens type.");
            }
            lensCategory = requireLensCategories().findById(request.lensCategoryId())
                    .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_CATEGORY_INVALID",
                            "The selected lens category does not exist."));
            lensOptions.findAllByLensCategory_IdAndNameIgnoreCase(lensCategory.getId(), request.name().trim())
                    .stream()
                    .filter(existing -> "TYPE".equals(existing.getCategory()))
                    .filter(existing -> !existing.getId().equals(option.getId()))
                    .findFirst()
                    .ifPresent(existing -> {
                        throw new ApiException(HttpStatus.CONFLICT,"LENS_TYPE_NAME_CONFLICT",
                                "A lens type with this name already exists in the selected category.");
                    });
        }
        if ("MODEL".equals(request.category())) {
            String parentCode = request.parentCode() == null ? "" : request.parentCode().trim().toUpperCase(Locale.ROOT);
            if (parentCode.isBlank()) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_PARENT_REQUIRED","Select a parent lens type for this child category.");
            }
            parent = lensOptions.findByCode(parentCode)
                    .filter(value -> "TYPE".equals(value.getCategory()))
                    .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_PARENT_INVALID","The selected parent lens type does not exist."));
            if (request.lensCategoryId() != null && !request.lensCategoryId().isBlank() && !Objects.equals(
                    parent.getLensCategory() == null ? null : parent.getLensCategory().getId(),
                    request.lensCategoryId())) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_PARENT_CATEGORY_MISMATCH",
                        "A child category must belong to the selected main category and lens type.");
            }
            lensOptions.findAllByParent_IdAndNameIgnoreCase(parent.getId(), request.name().trim())
                    .stream()
                    .filter(existing -> "MODEL".equals(existing.getCategory()))
                    .filter(existing -> !existing.getId().equals(option.getId()))
                    .findFirst()
                    .ifPresent(existing -> {
                        throw new ApiException(HttpStatus.CONFLICT,"LENS_CHILD_CATEGORY_NAME_CONFLICT",
                                "A child category with this name already exists under the selected lens type.");
                    });
        }
        option.setCode(code); option.setName(request.name().trim()); option.setCategory(optionCategory);
        option.setLensCategory("TYPE".equals(optionCategory) ? lensCategory : null);
        option.setBenefits(request.benefits().trim());
        option.setAdditionalCost(request.additionalCost());
        option.setPreparationDays(request.preparationDays());
        option.setAvailable(request.available());
        option.setDisplayOrder(request.displayOrder());
        option.setParent(parent);
        option.setImageUrl(request.imageUrl() == null || request.imageUrl().isBlank() ? null : request.imageUrl().trim());
        option.getApplicability().clear();
        if ("COATING".equals(optionCategory) || "MATERIAL".equals(optionCategory)) {
            addApplicability(option, request.applicableTo());
        }
        LensOption saved = lensOptions.save(option);
        return lensResponse(saved, false, null);
    }
    @Transactional
    public void deleteLensOption(String id) {
        LensOption option = lensOptions.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND,"LENS_OPTION_NOT_FOUND","Lens option was not found."));
        lensOptions.delete(option);
    }
    @Transactional(readOnly=true)
    public PrescriptionFile file(org.springframework.security.core.Authentication auth,String id) {
        return files.findByIdAndPrescriptionUserId(id,current.require(auth).getId())
                .orElseThrow(()->new ApiException(HttpStatus.NOT_FOUND,"FILE_NOT_FOUND","Prescription file was not found."));
    }
    @Transactional(readOnly=true)
    public PrescriptionFile adminFile(String id) {
        return files.findById(id).orElseThrow(()->new ApiException(HttpStatus.NOT_FOUND,"FILE_NOT_FOUND","Prescription file was not found."));
    }
    @Transactional(readOnly=true)
    public InputStream download(org.springframework.security.core.Authentication auth,String id) throws IOException {
        return storage.load(file(auth,id).getStorageKey());
    }
    @Transactional(readOnly=true)
    public InputStream adminDownload(String id) throws IOException {
        return storage.load(adminFile(id).getStorageKey());
    }
    @Transactional(readOnly=true)
    public List<PrescriptionResponse> adminList(String status) {
        return prescriptions.findByStatusOrderByCreatedAtAsc(status==null?"PENDING_REVIEW":status).stream().map(this::response).toList();
    }
    @Transactional
    public PrescriptionResponse review(org.springframework.security.core.Authentication auth,String id,PrescriptionReviewRequest request) {
        User reviewer=current.require(auth); Prescription p=prescriptions.findById(id).orElseThrow(()->new ApiException(HttpStatus.NOT_FOUND,"PRESCRIPTION_NOT_FOUND","Prescription was not found."));
        if ("APPROVED".equals(request.status())) {
            if (!p.isCustomerConfirmed()) {
                throw new ApiException(HttpStatus.CONFLICT,"PRESCRIPTION_CONFIRMATION_REQUIRED","The customer must confirm prescription values before approval.");
            }
            validateForConfirmation(p);
        }
        p.setStatus(request.status()); p.setReviewNote(request.reviewNote()); p.setReviewedBy(reviewer.getId()); p.setReviewedAt(Instant.now());
        Prescription saved=prescriptions.save(p); notifications.create(p.getUser(),"PRESCRIPTION_"+request.status(),"Prescription review updated","Your prescription review status is "+request.status().toLowerCase()+"."); return response(saved);
    }
    private Prescription owned(org.springframework.security.core.Authentication auth,String id){return prescriptions.findByIdAndUserId(id,current.require(auth).getId()).orElseThrow(()->new ApiException(HttpStatus.NOT_FOUND,"PRESCRIPTION_NOT_FOUND","Prescription was not found."));}
    private void copy(PrescriptionRequest r,Prescription p){
        validatePrescriptionValues(r.rightSph(), r.rightCyl(), r.rightAdd(), r.leftSph(), r.leftCyl(),
                r.leftAdd(), r.pd(), r.rightPd(), r.leftPd(),
                p.getPd() != null && p.getPd().compareTo(new BigDecimal("40.00")) > 0
                        && r.pd() != null && p.getPd().compareTo(r.pd()) == 0
                        && r.rightPd() == null && r.leftPd() == null);
        p.setPatientName(Objects.requireNonNullElse(r.patientName(),"").trim()); p.setPrescriptionDate(r.prescriptionDate()); p.setExpiryDate(r.expiryDate());
        p.setRightSph(r.rightSph()); p.setRightCyl(r.rightCyl()); p.setRightAxis(r.rightAxis()); p.setRightAdd(r.rightAdd());
        p.setLeftSph(r.leftSph()); p.setLeftCyl(r.leftCyl()); p.setLeftAxis(r.leftAxis()); p.setLeftAdd(r.leftAdd());
        p.setRightPd(r.rightPd()); p.setLeftPd(r.leftPd());
        p.setPd(r.rightPd()!=null && r.leftPd()!=null ? r.rightPd().add(r.leftPd()) : r.pd());
        if (r.source()!=null) p.setSource(r.source());
        if (r.extractionStatus()!=null) p.setExtractionStatus(r.extractionStatus());
        if (r.extractionConfidence()!=null) p.setExtractionConfidence(r.extractionConfidence());
        if (r.productId()!=null) p.setProduct(products.findById(r.productId())
                .orElseThrow(()->new ApiException(HttpStatus.NOT_FOUND,"PRODUCT_NOT_FOUND","Product was not found.")));
        if (r.lensCategoryId()!=null) {
            LensCategory category = requireLensCategories().findById(r.lensCategoryId())
                    .filter(LensCategory::isActive)
                    .filter(LensCategory::isRequiresPrescription)
                    .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_CATEGORY_INVALID",
                            "Select an active lens category that requires a prescription."));
            p.setLensCategory(category);
        }
        if (r.selectedLensCodes()!=null) p.setSelectedLensCodes(String.join(",",r.selectedLensCodes()));
        retainEligibleLensCodes(p);
    }
    private void validateFile(MultipartFile f){
        if(f==null||f.isEmpty()||f.getOriginalFilename()==null||f.getOriginalFilename().isBlank())throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_FILE","A non-empty prescription file is required.");
        if(f.getSize()>10L*1024*1024)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"FILE_TOO_LARGE","Prescription files must be 10 MB or smaller.");
        if(!List.of("image/jpeg","image/png","application/pdf").contains(f.getContentType()))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_FILE_TYPE","Only JPEG, PNG, and PDF files are allowed.");
    }
    private void validateFileSignature(byte[] bytes,String contentType) {
        boolean valid = switch (contentType) {
            case "image/jpeg" -> bytes.length >= 3 && (bytes[0]&255)==0xff && (bytes[1]&255)==0xd8 && (bytes[2]&255)==0xff;
            case "image/png" -> bytes.length >= 8 && (bytes[0]&255)==0x89 && bytes[1]=='P' && bytes[2]=='N' && bytes[3]=='G'
                    && bytes[4]==13 && bytes[5]==10 && bytes[6]==26 && bytes[7]==10;
            case "application/pdf" -> bytes.length >= 5 && new String(bytes,0,5,StandardCharsets.US_ASCII).equals("%PDF-");
            default -> false;
        };
        if (!valid) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_FILE_CONTENT","The uploaded file content does not match its file type.");
    }
    private String safeFilename(String filename) {
        String value=filename.replaceAll("[\\r\\n\\\\/\\p{Cntrl}]","_");
        return value.length()>255?value.substring(value.length()-255):value;
    }
    private void validateForConfirmation(Prescription p) {
        validatePrescriptionValues(p.getRightSph(), p.getRightCyl(), p.getRightAdd(), p.getLeftSph(), p.getLeftCyl(),
                p.getLeftAdd(), p.getPd(), p.getRightPd(), p.getLeftPd(),
                p.getPd() != null && p.getPd().compareTo(new BigDecimal("40.00")) > 0
                        && p.getRightPd() == null && p.getLeftPd() == null);
        if (p.getPatientName()==null || p.getPatientName().isBlank()
                || p.getRightSph()==null || p.getRightCyl()==null || p.getLeftSph()==null || p.getLeftCyl()==null
                || (p.getRightCyl().compareTo(BigDecimal.ZERO)!=0 && p.getRightAxis()==null)
                || (p.getLeftCyl().compareTo(BigDecimal.ZERO)!=0 && p.getLeftAxis()==null)
                || (p.getPd()==null && (p.getRightPd()==null || p.getLeftPd()==null))) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"PRESCRIPTION_INCOMPLETE","Enter the required SPH, CYL, applicable AXIS, and PD values before confirming.");
        }
        if (p.getPrescriptionDate() != null && p.getExpiryDate() != null
                && p.getExpiryDate().isBefore(p.getPrescriptionDate())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_PRESCRIPTION_DATES",
                    "Prescription expiry date cannot be before its issue date.");
        }
    }
    private void validatePrescriptionValues(BigDecimal rightSph, BigDecimal rightCyl, BigDecimal rightAdd,
                                            BigDecimal leftSph, BigDecimal leftCyl, BigDecimal leftAdd,
                                            BigDecimal pd, BigDecimal rightPd, BigDecimal leftPd, boolean unchangedLegacyPd) {
        validateDecimal("rightSph", rightSph, new BigDecimal("-15.00"), new BigDecimal("15.00"));
        validateDecimal("rightCyl", rightCyl, new BigDecimal("-8.00"), new BigDecimal("6.00"));
        validateDecimal("rightAdd", rightAdd, BigDecimal.ZERO, new BigDecimal("3.50"));
        validateDecimal("leftSph", leftSph, new BigDecimal("-15.00"), new BigDecimal("15.00"));
        validateDecimal("leftCyl", leftCyl, new BigDecimal("-8.00"), new BigDecimal("6.00"));
        validateDecimal("leftAdd", leftAdd, BigDecimal.ZERO, new BigDecimal("3.50"));
        if (rightAdd != null && rightAdd.signum() > 0 && rightAdd.compareTo(BigDecimal.ONE) < 0) {
            invalidPrescriptionValue("rightAdd", "must be 0 or between 1.00 and 3.50");
        }
        if (leftAdd != null && leftAdd.signum() > 0 && leftAdd.compareTo(BigDecimal.ONE) < 0) {
            invalidPrescriptionValue("leftAdd", "must be 0 or between 1.00 and 3.50");
        }
        validateDecimal("rightPd", rightPd, new BigDecimal("15.00"), new BigDecimal("40.00"));
        validateDecimal("leftPd", leftPd, new BigDecimal("15.00"), new BigDecimal("40.00"));
        if (pd != null && !(rightPd != null && leftPd != null)) {
            validateDecimal("pd", pd, new BigDecimal("15.00"), unchangedLegacyPd
                    ? new BigDecimal("80.00") : new BigDecimal("40.00"));
        } else if (pd != null && pd.scale() > 2) {
            invalidPrescriptionValue("pd", "must use no more than two decimal places");
        }
    }
    private void validateDecimal(String field, BigDecimal value, BigDecimal min, BigDecimal max) {
        if (value != null && (value.scale() > 2 || value.compareTo(min) < 0 || value.compareTo(max) > 0)) {
            invalidPrescriptionValue(field, "must be between " + min.toPlainString() + " and " + max.toPlainString()
                    + " with no more than two decimal places");
        }
    }
    private void invalidPrescriptionValue(String field, String detail) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PRESCRIPTION_VALUE",
                "Prescription " + field + " " + detail + ".");
    }
    private void retainEligibleLensCodes(Prescription p) {
        if (p.getSelectedLensCodes() == null || p.getSelectedLensCodes().isBlank()) return;
        List<String> eligible = Arrays.stream(p.getSelectedLensCodes().split(","))
                .filter(code -> lensOptions.findByCode(code)
                        .filter(this::isCustomerAvailable)
                        .isPresent())
                .toList();
        p.setSelectedLensCodes(String.join(",", eligible));
    }
    private void validateLensOptionRequest(LensOptionRequest request) {
        if (request.category() == null || !Set.of("TYPE", "MODEL", "COATING", "MATERIAL")
                .contains(request.category().trim().toUpperCase(Locale.ROOT))) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_LENS_OPTION_CATEGORY",
                    "Select a valid lens option category.");
        }
        if (request.additionalCost() == null || request.additionalCost().signum() < 0
                || request.additionalCost().scale() > 2) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_LENS_OPTION_PRICE",
                    "Lens option prices must be non-negative and use no more than two decimal places.");
        }
        if (request.displayOrder() < 0 || request.displayOrder() > 10000) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_LENS_OPTION_ORDER",
                    "Display order must be between 0 and 10000.");
        }
    }
    private LensOptionResponse lensResponse(LensOption option, boolean recommended, String reason) {
        return new LensOptionResponse(option.getId(),option.getCode(),option.getName(),option.getCategory(),
                option.getBenefits(),option.getAdditionalCost(),option.getPreparationDays(),option.isAvailable(),
                option.getDisplayOrder(),recommended,reason,
                option.getParent() == null ? null : option.getParent().getCode(), option.getImageUrl(),
                option.getLensCategory() != null ? option.getLensCategory().getId()
                        : option.getParent() != null && option.getParent().getLensCategory() != null
                        ? option.getParent().getLensCategory().getId() : null,
                option.getApplicability().stream().map(mapping -> new LensOptionApplicabilityResponse(
                        mapping.getLensCategory().getId(),
                        mapping.getLensType() == null ? null : mapping.getLensType().getCode())).toList());
    }
    private List<LensOption> publicOptions() {
        return publicOptions(null, null);
    }
    private List<LensOption> publicOptions(String lensCategoryId, String lensTypeCode) {
        return lensOptions.findByAvailableTrueAndAdditionalCostGreaterThanEqualOrderByCategoryAscDisplayOrderAscNameAsc(BigDecimal.ZERO)
                .stream().filter(this::isCustomerAvailable)
                .filter(option -> lensTypeCode == null || !"MODEL".equals(option.getCategory())
                        || option.getParent() != null && lensTypeCode.equals(option.getParent().getCode()))
                .filter(option -> lensCategoryId == null || appliesToCategoryAndType(option, lensCategoryId, lensTypeCode))
                .toList();
    }
    private boolean isCustomerAvailable(LensOption option) {
        if (!option.isAvailable() || option.getAdditionalCost() == null
                || option.getAdditionalCost().signum() < 0) return false;
        if ("TYPE".equals(option.getCategory())) {
            return option.getLensCategory() != null && option.getLensCategory().isActive();
        }
        if (!"MODEL".equals(option.getCategory())) return true;
        return option.getParent() != null && "TYPE".equals(option.getParent().getCategory())
                && option.getParent().isAvailable() && option.getParent().getLensCategory() != null
                && option.getParent().getLensCategory().isActive();
    }
    private void validateCategoryAndModel(List<LensOption> selected) {
        List<LensOption> categories = selected.stream().filter(option -> "TYPE".equals(option.getCategory())).toList();
        List<LensOption> models = selected.stream().filter(option -> "MODEL".equals(option.getCategory())).toList();
        if (categories.size() != 1 || models.size() > 1
                || !models.isEmpty() && (models.getFirst().getParent() == null
                || !models.getFirst().getParent().getId().equals(categories.getFirst().getId()))) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_LENS_SELECTION",
                    "Select one lens type and no more than one child category belonging to that type.");
        }
        LensOption selectedType = categories.getFirst();
        boolean hasActiveChildCategories = lensOptions.findAllByOrderByCategoryAscDisplayOrderAscNameAsc().stream()
                .anyMatch(option -> "MODEL".equals(option.getCategory())
                        && selectedType.getId().equals(option.getParent() == null ? null : option.getParent().getId())
                        && isCustomerAvailable(option));
        if (hasActiveChildCategories && models.isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_CHILD_CATEGORY_REQUIRED",
                    "Select a child category for the chosen lens type.");
        }
    }
    private boolean appliesToCategoryAndType(LensOption option, String categoryId, String typeCode) {
        if ("TYPE".equals(option.getCategory())) return categoryId.equals(
                option.getLensCategory() == null ? null : option.getLensCategory().getId());
        if ("MODEL".equals(option.getCategory())) return option.getParent() != null
                && categoryId.equals(option.getParent().getLensCategory() == null
                ? null : option.getParent().getLensCategory().getId())
                && (typeCode == null || typeCode.equals(option.getParent().getCode()));
        return option.getApplicability().stream().anyMatch(mapping ->
                categoryId.equals(mapping.getLensCategory().getId())
                        && (typeCode == null || mapping.getLensType() == null
                        || typeCode.equals(mapping.getLensType().getCode()))
                        && mapping.getLensCategory().isActive()
                        && (mapping.getLensType() == null || mapping.getLensType().isAvailable()));
    }
    private void validateApplicability(List<LensOption> selected, LensOption selectedType) {
        for (LensOption option : selected) {
            if (!"COATING".equals(option.getCategory()) && !"MATERIAL".equals(option.getCategory())) continue;
            if (!option.getApplicability().stream().anyMatch(mapping ->
                    selectedType.getLensCategory() != null
                            && selectedType.getLensCategory().getId().equals(mapping.getLensCategory().getId())
                            && (mapping.getLensType() == null || mapping.getLensType().getId().equals(selectedType.getId())))) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_OPTION_NOT_APPLICABLE",
                        "A selected coating or material is not configured for this lens category and type.");
            }
        }
    }
    private void addApplicability(LensOption option, List<LensOptionApplicabilityRequest> requests) {
        if (requests == null) return;
        Set<String> unique = new HashSet<>();
        for (LensOptionApplicabilityRequest request : requests) {
            LensCategory category = requireLensCategories().findById(request.lensCategoryId())
                    .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_CATEGORY_INVALID",
                            "An applicable lens category does not exist."));
            LensOption type = null;
            if (request.lensTypeCode() != null && !request.lensTypeCode().isBlank()) {
                type = lensOptions.findByCode(request.lensTypeCode().trim().toUpperCase(Locale.ROOT))
                        .filter(value -> "TYPE".equals(value.getCategory()))
                        .filter(value -> value.getLensCategory() != null
                                && value.getLensCategory().getId().equals(category.getId()))
                        .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"LENS_TYPE_INVALID",
                                "An applicable lens type must belong to its selected category."));
            }
            String key = category.getId() + ":" + (type == null ? "" : type.getId());
            if (!unique.add(key)) continue;
            LensOptionApplicability mapping = new LensOptionApplicability();
            mapping.setOption(option);
            mapping.setLensCategory(category);
            mapping.setLensType(type);
            option.getApplicability().add(mapping);
        }
    }
    private LensCategoryResponse lensCategoryResponse(LensCategory value) {
        return new LensCategoryResponse(value.getId(), value.getName(), value.getDescription(), value.getImageUrl(),
                value.isActive(), value.isRequiresPrescription(), value.getDisplayOrder());
    }
    private LensCategoryRepository requireLensCategories() {
        if (lensCategories == null) throw new IllegalStateException("Lens category management is unavailable.");
        return lensCategories;
    }
    private boolean isRecommended(String code, boolean addPresent, boolean highPower) {
        return switch (code) {
            case "HIGH_INDEX" -> highPower;
            default -> false;
        };
    }
    private String recommendationReason(String code) {
        return switch (code) {
            case "HIGH_INDEX" -> "Your prescription includes higher powers; ask an optician about lens material options.";
            default -> null;
        };
    }
    private boolean positive(BigDecimal value) { return value!=null && value.compareTo(BigDecimal.ZERO)>0; }
    private BigDecimal maxAbs(BigDecimal... values) {
        return Arrays.stream(values).filter(Objects::nonNull).map(BigDecimal::abs).max(BigDecimal::compareTo).orElse(BigDecimal.ZERO);
    }
    private List<String> selectedCodes(Prescription prescription) {
        return prescription.getSelectedLensCodes()==null || prescription.getSelectedLensCodes().isBlank()
                ? List.of() : Arrays.asList(prescription.getSelectedLensCodes().split(","));
    }
    private List<String> missingFields(Prescription p) {
        if (!"UPLOAD".equals(p.getSource()) || "NOT_RUN".equals(p.getExtractionStatus())) return List.of();
        List<String> missing = new ArrayList<>();
        if (p.getPatientName()==null || p.getPatientName().isBlank()) missing.add("patientName");
        if (p.getRightSph()==null) missing.add("rightSph");
        if (p.getRightCyl()==null) missing.add("rightCyl");
        if (p.getRightCyl()!=null && p.getRightCyl().compareTo(BigDecimal.ZERO)!=0 && p.getRightAxis()==null) missing.add("rightAxis");
        if (p.getLeftSph()==null) missing.add("leftSph");
        if (p.getLeftCyl()==null) missing.add("leftCyl");
        if (p.getLeftCyl()!=null && p.getLeftCyl().compareTo(BigDecimal.ZERO)!=0 && p.getLeftAxis()==null) missing.add("leftAxis");
        if (p.getPd()==null) missing.add("pd");
        return missing;
    }
    private FileResponse fileResponse(PrescriptionFile f){return new FileResponse(f.getId(),f.getOriginalName(),f.getContentType(),f.getSizeBytes(),f.getChecksum());}
    private PrescriptionResponse response(Prescription p){return new PrescriptionResponse(p.getId(),p.getPatientName(),p.getPrescriptionDate(),p.getRightSph(),p.getRightCyl(),p.getRightAxis(),p.getRightAdd(),p.getLeftSph(),p.getLeftCyl(),p.getLeftAxis(),p.getLeftAdd(),p.getPd(),p.getStatus(),p.getReviewNote(),files.findByPrescriptionId(p.getId()).stream().map(this::fileResponse).toList(),p.getRightPd(),p.getLeftPd(),p.getExpiryDate(),p.getSource(),p.getExtractionStatus(),p.getExtractionConfidence(),p.isCustomerConfirmed(),p.getProduct()==null?null:p.getProduct().getId(),p.getOrder()==null?null:p.getOrder().getId(),selectedCodes(p),missingFields(p),p.getLensCategory()==null?null:p.getLensCategory().getId());}
}
