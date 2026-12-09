package com.dreamspex.payment;
import com.dreamspex.auth.entity.User;
import com.dreamspex.franchise.FranchiseService;
import com.dreamspex.common.ApiException;
import com.dreamspex.catalog.entity.ProductVariant;
import com.dreamspex.catalog.repository.ProductVariantRepository;
import com.dreamspex.notification.NotificationService;
import com.dreamspex.order.Order;
import com.dreamspex.order.OrderItem;
import com.dreamspex.order.OrderRepository;
import com.dreamspex.order.OrderStatusHistory;
import com.dreamspex.returns.ReturnRefundProcessor;
import com.dreamspex.shopping.entity.Cart;
import com.dreamspex.shopping.entity.CartItem;
import com.dreamspex.shopping.repository.CartRepository;
import com.dreamspex.loyalty.LoyaltyService;
import com.dreamspex.security.CurrentUser;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import static com.dreamspex.order.OrderDtos.*;

@Service
public class PaymentService {
    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);
    private static final Duration PAYMENT_LIFETIME = Duration.ofMinutes(15);
    @Autowired private LoyaltyService loyaltyService;
    @Autowired(required = false) private FranchiseService franchiseService;
    private static final Set<String> REFUND_WEBHOOK_EVENTS =
            Set.of("refund.created", "refund.processed", "refund.failed");
    private static final Set<String> REFUND_STATUSES = Set.of("created", "pending", "processed", "failed");

    private final CurrentUser current;
    private final OrderRepository orders;
    private final CartRepository carts;
    private final PaymentRepository payments;
    private final PaymentWebhookEventRepository events;
    private final PaymentProperties properties;
    private final ObjectMapper mapper;
    private final NotificationService notifications;
    private final RazorpayGateway razorpay;
    private final ReturnRefundProcessor returnRefundProcessor;
    private final ProductVariantRepository variants;

    public PaymentService(CurrentUser current, OrderRepository orders, CartRepository carts, PaymentRepository payments,
                          PaymentWebhookEventRepository events, PaymentProperties properties, ObjectMapper mapper,
                          NotificationService notifications, RazorpayGateway razorpay,
                          ReturnRefundProcessor returnRefundProcessor, ProductVariantRepository variants) {
        this.current = current;
        this.orders = orders;
        this.carts = carts;
        this.payments = payments;
        this.events = events;
        this.properties = properties;
        this.mapper = mapper;
        this.notifications = notifications;
        this.razorpay = razorpay;
        this.returnRefundProcessor = returnRefundProcessor;
        this.variants = variants;
    }

    @Transactional
    public PaymentOrderResponse create(org.springframework.security.core.Authentication auth, String orderId) {
        User user = current.require(auth);
        Order order = orders.findByIdAndUserIdForUpdate(orderId, user.getId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Order was not found."));
        if (!"PENDING_PAYMENT".equals(order.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "PAYMENT_NOT_ALLOWED",
                    "Payment cannot be created for this order.");
        }
        Instant now = Instant.now();
        if (order.getPaymentExpiresAt() == null) {
            order.setPaymentExpiresAt(now.plus(PAYMENT_LIFETIME));
        } else if (!order.getPaymentExpiresAt().isAfter(now)) {
            throw new ApiException(HttpStatus.CONFLICT, "PAYMENT_EXPIRED",
                    "The payment deadline for this order has passed.");
        }
        if (franchiseService != null) franchiseService.ensureOrderReserved(order);
        Payment payment = payments.findByProviderAndOrderId(properties.provider(), order.getId()).orElseGet(() -> {
            Payment created = new Payment();
            created.setOrder(order);
            created.setProvider(properties.provider());
            created.setAmount(order.getTotalAmount());
            created.setProviderOrderId(razorpay.createOrder(
                    order.getOrderNumber(), created.getAmount(), created.getCurrency()));
            return payments.save(created);
        });
        requireOrderAmount(payment);
        if ("FAILED".equals(payment.getStatus())) {
            payment.setStatus("CREATED");
            order.setPaymentStatus("PENDING");
            payments.save(payment);
        }
        return new PaymentOrderResponse(paymentResponse(payment), properties.keyId());
    }

    @Transactional
    public PaymentResponse verify(org.springframework.security.core.Authentication auth, String orderId,
                                  PaymentVerificationRequest request) {
        User user = current.require(auth);
        Payment payment = payments.findByProviderAndProviderOrderId(properties.provider(), request.providerOrderId())
                .filter(value -> value.getOrder().getId().equals(orderId)
                        && value.getOrder().getUser().getId().equals(user.getId()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment was not found."));
        requireOrderAmount(payment);
        if ("CAPTURED".equals(payment.getStatus())) {
            if (!request.providerPaymentId().equals(payment.getProviderPaymentId())) {
                throw new ApiException(HttpStatus.CONFLICT, "PAYMENT_ALREADY_VERIFIED",
                        "Payment has already been verified.");
            }
            return paymentResponse(payment);
        }
        if (properties.keySecret() == null || properties.keySecret().isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PAYMENT_NOT_CONFIGURED",
                    "Razorpay credentials are not configured.");
        }
        if (!constantTime(request.signature(),
                sign(request.providerOrderId() + "|" + request.providerPaymentId(), properties.keySecret()))) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_PAYMENT_SIGNATURE",
                    "Payment signature is invalid.");
        }
        if (payments.findByProviderAndProviderPaymentId(properties.provider(), request.providerPaymentId())
                .filter(existing -> !existing.getId().equals(payment.getId())).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "PAYMENT_ALREADY_USED", "Payment has already been used.");
        }
        RazorpayGateway.RazorpayPayment remote = razorpay.fetchPayment(request.providerPaymentId());
        if (!request.providerOrderId().equals(remote.orderId())
                || remote.amount() != payment.getAmount().movePointRight(2).longValueExact()
                || !"INR".equalsIgnoreCase(remote.currency()) || !"captured".equalsIgnoreCase(remote.status())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PAYMENT_MISMATCH",
                    "Payment details do not match the order.");
        }
        Order order = orders.findByIdForUpdate(payment.getOrder().getId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Order was not found."));
        payment.setOrder(order);
        payment.setProviderPaymentId(request.providerPaymentId());
        payment.setSignatureVerified(true);
        payment.setStatus("CAPTURED");
        if (isPaymentExpired(order, Instant.now()) || !"PENDING_PAYMENT".equals(order.getStatus())) {
            requestLatePaymentRefund(payment, order);
            return paymentResponse(payments.save(payment));
        }
        try {
            markOrderPaid(order, user);
        } catch (ApiException stockError) {
            if (!Set.of("STOCK_UNAVAILABLE", "INSUFFICIENT_STOCK", "FRANCHISE_STOCK_UNAVAILABLE")
                    .contains(stockError.code())) throw stockError;
            requestLatePaymentRefund(payment, order);
            return paymentResponse(payments.save(payment));
        }
        notifications.create(order.getUser(), "PAYMENT_CAPTURED", "Payment confirmed",
                "Payment for order " + order.getOrderNumber() + " was confirmed.");
        return paymentResponse(payments.save(payment));
    }

    @Transactional
    public PaymentResponse failed(org.springframework.security.core.Authentication auth, String orderId,
                                  PaymentFailureRequest request) {
        User user = current.require(auth);
        Payment payment = payments.findByProviderAndProviderOrderId(properties.provider(), request.providerOrderId())
                .filter(value -> value.getOrder().getId().equals(orderId)
                        && value.getOrder().getUser().getId().equals(user.getId()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment was not found."));
        Order order = orders.findByIdForUpdate(payment.getOrder().getId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Order was not found."));
        payment.setOrder(order);
        if (!"CAPTURED".equals(payment.getStatus())) {
            if (isPaymentExpired(order, Instant.now())) {
                expireOrder(order, Instant.now());
                payment.setStatus("EXPIRED");
                return paymentResponse(payments.save(payment));
            }
            if (!"PENDING_PAYMENT".equals(order.getStatus())) return paymentResponse(payment);
            payment.setStatus("FAILED");
            payment.getOrder().setPaymentStatus("FAILED");
            if (franchiseService != null) franchiseService.releaseOrder(order, false);
            enqueuePaymentFailure(order);
            if (loyaltyService != null && order.getLoyaltyPointsRedeemed() > 0) {
                loyaltyService.restoreRedemption(order,
                        "ORDER:" + order.getId() + ":PAYMENT_FAILED_REDEMPTION_REVERSAL",
                        order.getTotalAmount());
                order.setTotalAmount(order.getTotalAmount().add(order.getLoyaltyDiscountAmount()));
                order.setLoyaltyDiscountAmount(BigDecimal.ZERO);
                order.setLoyaltyPointsRedeemed(0);
            }
            if (request.providerPaymentId() != null && !request.providerPaymentId().isBlank()) {
                payment.setProviderPaymentId(request.providerPaymentId());
            }
            return paymentResponse(payments.save(payment));
        }
        return paymentResponse(payment);
    }

    @Transactional(readOnly = true)
    public PaymentResponse get(org.springframework.security.core.Authentication auth, String id) {
        return paymentResponse(payments.findByIdAndOrderUserId(id, current.require(auth).getId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment was not found.")));
    }

    @Transactional(readOnly = true)
    public java.util.List<PaymentResponse> adminList() {
        return payments.findAllByOrderByCreatedAtDesc().stream().map(this::paymentResponse).toList();
    }

    @Transactional
    public PaymentResponse webhook(String signature, String eventId, String payload) {
        if (properties.webhookSecret() == null || properties.webhookSecret().isBlank()
                || !constantTime(signature, sign(payload, properties.webhookSecret()))) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_PAYMENT_SIGNATURE",
                    "Payment signature is invalid.");
        }
        if (eventId == null || eventId.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "WEBHOOK_EVENT_REQUIRED", "Webhook event id is required.");
        }
        if (events.existsByProviderAndEventId(properties.provider(), eventId)) {
            return webhookResponse("DUPLICATE");
        }
        try {
            JsonNode root = mapper.readTree(payload);
            String event = root.path("event").asText();
            if (event.startsWith("refund.")) {
                if (!REFUND_WEBHOOK_EVENTS.contains(event)) {
                    saveWebhookEvent(eventId, payload);
                    return webhookResponse("REFUND_EVENT_IGNORED");
                }
                processRefundWebhook(root);
                saveWebhookEvent(eventId, payload);
                return webhookResponse("REFUND_EVENT");
            }

            JsonNode entity = root.path("payload").path("payment").path("entity");
            String providerOrder = entity.path("order_id").asText();
            String providerPayment = entity.path("id").asText();
            Payment payment = payments.findByProviderAndProviderOrderId(properties.provider(), providerOrder)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND",
                            "Payment was not found."));
            Order order = orders.findByIdForUpdate(payment.getOrder().getId())
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Order was not found."));
            if (events.existsByProviderAndEventId(properties.provider(), eventId)) {
                return webhookResponse("DUPLICATE");
            }
            payment.setOrder(order);
            if (entity.path("amount").asLong() != payment.getAmount().movePointRight(2).longValueExact()
                    || !"INR".equalsIgnoreCase(entity.path("currency").asText())) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PAYMENT_MISMATCH",
                        "Payment details do not match the order.");
            }
            if (event.contains("captured") || event.contains("paid")) {
                Optional<Payment> usedPayment = payments.findByProviderAndProviderPaymentId(
                        properties.provider(), providerPayment);
                if (usedPayment.filter(value -> !value.getId().equals(payment.getId())).isPresent()) {
                    throw new ApiException(HttpStatus.CONFLICT, "PAYMENT_ALREADY_USED",
                            "Payment has already been used.");
                }
                if (!"CAPTURED".equals(payment.getStatus()) || !"PAID".equals(order.getPaymentStatus())) {
                    payment.setProviderPaymentId(providerPayment);
                    payment.setSignatureVerified(true);
                    payment.setStatus("CAPTURED");
                    if (isPaymentExpired(order, Instant.now()) || !"PENDING_PAYMENT".equals(order.getStatus())) {
                        requestLatePaymentRefund(payment, order);
                    } else {
                        try {
                            markOrderPaid(order, order.getUser());
                            notifications.create(order.getUser(), "PAYMENT_CAPTURED", "Payment confirmed",
                                    "Payment for order " + order.getOrderNumber() + " was confirmed.");
                        } catch (ApiException stockError) {
                            if (!Set.of("STOCK_UNAVAILABLE", "INSUFFICIENT_STOCK",
                                    "FRANCHISE_STOCK_UNAVAILABLE").contains(stockError.code())) throw stockError;
                            requestLatePaymentRefund(payment, order);
                        }
                    }
                }
            } else if (event.contains("failed") && !"CAPTURED".equals(payment.getStatus())
                    && !"REFUND_PENDING".equals(payment.getStatus())
                    && !"REFUNDED".equals(payment.getStatus())) {
                if (isPaymentExpired(order, Instant.now())) {
                    expireOrder(order, Instant.now());
                    payment.setStatus("EXPIRED");
                } else if ("PENDING_PAYMENT".equals(order.getStatus())) {
                    payment.setProviderPaymentId(providerPayment);
                    payment.setSignatureVerified(true);
                    payment.setStatus("FAILED");
                    order.setPaymentStatus("FAILED");
                    if (franchiseService != null) franchiseService.releaseOrder(order, false);
                    enqueuePaymentFailure(order);
                }
            }
            saveWebhookEvent(eventId, payload);
            return paymentResponse(payments.save(payment));
        } catch (java.io.IOException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WEBHOOK", "Payment webhook payload is invalid.");
        }
    }

    private void processRefundWebhook(JsonNode root) {
        JsonNode entity = root.path("payload").path("refund").path("entity");
        String refundId = requiredField(entity, "id");
        String paymentId = requiredField(entity, "payment_id");
        String status = requiredField(entity, "status").toLowerCase(java.util.Locale.ROOT);
        String currency = requiredField(entity, "currency");
        String amountValue = requiredField(entity, "amount");
        if (!REFUND_STATUSES.contains(status)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_REFUND_STATUS",
                    "Refund webhook contains an unsupported refund status.");
        }
        long amount;
        try {
            amount = Long.parseLong(amountValue);
        } catch (NumberFormatException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WEBHOOK",
                    "Refund webhook amount is invalid.", exception);
        }
        String receipt = entity.path("receipt").asText(null);
        if (receipt != null && receipt.isBlank()) receipt = null;
        long createdAtSeconds = entity.path("created_at").asLong(0);
        Instant createdAt = createdAtSeconds > 0 ? Instant.ofEpochSecond(createdAtSeconds) : null;
        boolean handled = returnRefundProcessor.handleGatewayEvent(properties.provider(), refundId, paymentId, amount,
                currency, status, receipt, createdAt);
        if (handled || receipt == null) return;
        Payment payment = payments.findByProviderAndProviderPaymentId(properties.provider(), paymentId)
                .filter(value -> Set.of("REFUND_PENDING", "REFUND_FAILED", "REFUNDED").contains(value.getStatus()))
                .orElse(null);
        if (payment == null || !("late" + payment.getOrder().getId()).equals(receipt)) return;
        if (amount != payment.getAmount().movePointRight(2).longValueExact()
                || !payment.getCurrency().equalsIgnoreCase(currency)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "REFUND_MISMATCH",
                    "Late payment refund does not match the stored payment.");
        }
        Order order = orders.findByIdForUpdate(payment.getOrder().getId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Order was not found."));
        payment.setOrder(order);
        String nextStatus = switch (status) {
            case "processed" -> "REFUNDED";
            case "failed" -> "REFUND_FAILED";
            default -> "REFUND_PENDING";
        };
        if (!nextStatus.equals(payment.getStatus())) {
            payment.setStatus(nextStatus);
            addHistory(order, order.getStatus(), "Late payment refund status: " + nextStatus + ".");
            notifications.create(order.getUser(), "PAYMENT_REFUND_RECONCILIATION",
                    "Payment refund update", "The late payment refund for order " + order.getOrderNumber()
                            + " is " + nextStatus.replace('_', ' ').toLowerCase(java.util.Locale.ROOT) + ".");
        }
    }

    private String requiredField(JsonNode entity, String field) {
        String value = entity.path(field).asText(null);
        if (value == null || value.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WEBHOOK",
                    "Refund webhook is missing a required field.");
        }
        return value;
    }

    private void saveWebhookEvent(String eventId, String payload) {
        PaymentWebhookEvent record = new PaymentWebhookEvent();
        record.setProvider(properties.provider());
        record.setEventId(eventId);
        record.setPayloadHash(hash(payload));
        events.save(record);
    }

    private PaymentResponse webhookResponse(String status) {
        return new PaymentResponse("", "", "", status, BigDecimal.ZERO, "INR", true);
    }

    private void markOrderPaid(Order order, User changedBy) {
        if ("PAID".equals(order.getPaymentStatus()) || "PAID".equals(order.getStatus())) return;
        if (!"PENDING_PAYMENT".equals(order.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "PAYMENT_NOT_ALLOWED",
                    "Payment cannot be confirmed for this order.");
        }
        if (isFranchiseManaged(order)) {
            if (franchiseService != null) franchiseService.commitOrder(order);
        } else {
            commitCatalogStock(order);
        }
        order.setPaymentStatus("PAID");
        order.setStatus("PAID");
        removePurchasedCartItems(order);
        notifications.enqueueSms("order:" + order.getId() + ":PAYMENT_SUCCESSFUL", "PAYMENT_SUCCESSFUL",
                order, Map.of("VAR1", order.getOrderNumber()));
        if (order.getHistory().stream().noneMatch(history -> "PAID".equals(history.getStatus()))) {
            addHistory(order, "PAID", "Payment confirmed", changedBy);
        }
    }

    private void commitCatalogStock(Order order) {
        Map<String, Integer> quantitiesByVariant = new LinkedHashMap<>();
        for (OrderItem item : order.getItems()) {
            quantitiesByVariant.merge(item.getVariant().getId(), item.getQuantity(), Integer::sum);
        }
        Map<String, ProductVariant> lockedVariants = new LinkedHashMap<>();
        for (Map.Entry<String, Integer> entry : quantitiesByVariant.entrySet()) {
            ProductVariant variant = variants.findWithLockById(entry.getKey())
                    .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "STOCK_UNAVAILABLE",
                            "An ordered product is no longer available."));
            if (variant.getQuantity() < entry.getValue()
                    || variant.getReservedQuantity() < entry.getValue()) {
                throw new ApiException(HttpStatus.CONFLICT, "STOCK_UNAVAILABLE",
                        "An ordered product no longer has enough reserved stock.");
            }
            lockedVariants.put(entry.getKey(), variant);
        }
        quantitiesByVariant.forEach((variantId, quantity) -> {
            ProductVariant variant = lockedVariants.get(variantId);
            variant.setQuantity(variant.getQuantity() - quantity);
            variant.setReservedQuantity(variant.getReservedQuantity() - quantity);
        });
    }

    @Scheduled(fixedDelayString = "${dreamspex.payment.expiry-poll-ms:30000}")
    @Transactional
    public void expirePendingPayments() {
        Instant now = Instant.now();
        for (String id : orders.findExpiredPendingPaymentIds(now)) {
            orders.findByIdForUpdate(id).ifPresent(order -> {
                if (!isPaymentExpired(order, now) || !"PENDING_PAYMENT".equals(order.getStatus())) return;
                Payment captured = payments.findAllByOrderId(order.getId()).stream()
                        .filter(payment -> "CAPTURED".equals(payment.getStatus())
                                && payment.isSignatureVerified() && payment.getProviderPaymentId() != null)
                        .findFirst().orElse(null);
                if (captured != null) requestLatePaymentRefund(captured, order);
                else expireOrder(order, now);
            });
        }

        for (Payment payment : payments.findAllByStatus("REFUND_PENDING")) {
            Order order = orders.findByIdForUpdate(payment.getOrder().getId()).orElse(null);
            if (order == null || !"REFUND_PENDING".equals(payment.getStatus())) continue;
            payment.setOrder(order);
            attemptLatePaymentRefund(payment, order);
        }
    }

    private boolean isPaymentExpired(Order order, Instant now) {
        return order.getPaymentExpiresAt() != null && !order.getPaymentExpiresAt().isAfter(now);
    }

    private void expireOrder(Order order, Instant now) {
        if (!"PENDING_PAYMENT".equals(order.getStatus()) || !isPaymentExpired(order, now)) return;
        order.setStatus("CANCELLED");
        order.setPaymentStatus("EXPIRED");
        addHistory(order, "CANCELLED", "Payment expired after 15 minutes.");
        releaseReservations(order);
        clearCheckoutCartItems(order);
        for (Payment payment : payments.findAllByOrderId(order.getId())) {
            if (Set.of("CREATED", "FAILED").contains(payment.getStatus())) payment.setStatus("EXPIRED");
        }
        if (loyaltyService != null && order.getLoyaltyPointsRedeemed() > 0) {
            loyaltyService.restoreRedemption(order,
                    "ORDER:" + order.getId() + ":PAYMENT_EXPIRED_REDEMPTION_REVERSAL",
                    order.getTotalAmount());
            order.setTotalAmount(order.getTotalAmount().add(order.getLoyaltyDiscountAmount()));
            order.setLoyaltyDiscountAmount(BigDecimal.ZERO);
            order.setLoyaltyPointsRedeemed(0);
        }
        notifications.create(order.getUser(), "ORDER_CANCELLED", "Payment window expired",
                "The payment window for order " + order.getOrderNumber() + " has expired.");
        notifications.enqueueSms("order:" + order.getId() + ":PAYMENT_EXPIRED", "PAYMENT_FAILED",
                order, Map.of("VAR1", order.getOrderNumber()));
    }

    private void requestLatePaymentRefund(Payment payment, Order order) {
        if ("PENDING_PAYMENT".equals(order.getStatus())) {
            order.setStatus("CANCELLED");
            order.setPaymentStatus("EXPIRED");
            addHistory(order, "CANCELLED", "Payment was captured after the order expired; refund reconciliation started.");
            releaseReservations(order);
            clearCheckoutCartItems(order);
            if (loyaltyService != null && order.getLoyaltyPointsRedeemed() > 0) {
                loyaltyService.restoreRedemption(order,
                        "ORDER:" + order.getId() + ":LATE_PAYMENT_REDEMPTION_REVERSAL",
                        order.getTotalAmount());
                order.setTotalAmount(order.getTotalAmount().add(order.getLoyaltyDiscountAmount()));
                order.setLoyaltyDiscountAmount(BigDecimal.ZERO);
                order.setLoyaltyPointsRedeemed(0);
            }
        } else if (!"PAID".equals(order.getPaymentStatus())) {
            order.setPaymentStatus("EXPIRED");
        }
        payment.setStatus("REFUND_PENDING");
        attemptLatePaymentRefund(payment, order);
    }

    private void attemptLatePaymentRefund(Payment payment, Order order) {
        if (payment.getProviderPaymentId() == null || payment.getProviderPaymentId().isBlank()) {
            log.error("Cannot reconcile late captured payment for order {}: provider payment ID is missing.",
                    order.getOrderNumber());
            return;
        }
        String receipt = "late" + order.getId();
        RazorpayGateway.RazorpayRefund refund;
        try {
            refund = razorpay.createOrFindRefund(payment.getProviderPaymentId(), payment.getAmount(), receipt);
        } catch (RazorpayGateway.PaymentGatewayException exception) {
            log.error("Late payment refund reconciliation failed for order {}. It will be retried.",
                    order.getOrderNumber(), exception);
            payment.setStatus("REFUND_PENDING");
            return;
        }
        String refundStatus = refund.status().toLowerCase(java.util.Locale.ROOT);
        String previousStatus = payment.getStatus();
        payment.setStatus("processed".equals(refundStatus) ? "REFUNDED"
                : "failed".equals(refundStatus) ? "REFUND_FAILED" : "REFUND_PENDING");
        if (!Objects.equals(previousStatus, payment.getStatus())) {
            addHistory(order, order.getStatus(), "Late payment refund status: " + payment.getStatus() + ".");
            notifications.create(order.getUser(), "PAYMENT_REFUND_RECONCILIATION",
                    "Payment refund update", "A payment arrived after its order expired. Refund status: "
                            + payment.getStatus() + ".");
        }
    }

    private void releaseReservations(Order order) {
        if (isFranchiseManaged(order)) {
            if (franchiseService != null) franchiseService.releaseOrder(order, false);
            return;
        }
        for (OrderItem item : order.getItems()) {
            ProductVariant variant = variants.findWithLockById(item.getVariant().getId()).orElse(null);
            if (variant == null) {
                log.warn("Cannot release catalog reservation for order {} and missing variant {}.",
                        order.getOrderNumber(), item.getVariant().getId());
                continue;
            }
            if (variant.getReservedQuantity() < item.getQuantity()) {
                log.warn("Catalog reservation is below order quantity for order {} and variant {}.",
                        order.getOrderNumber(), variant.getId());
            }
            variant.setReservedQuantity(Math.max(0, variant.getReservedQuantity() - item.getQuantity()));
        }
    }

    private boolean isFranchiseManaged(Order order) {
        return order.getFulfillmentStore() != null && order.getFulfillmentStore().isFranchiseManaged();
    }

    private void removePurchasedCartItems(Order order) {
        clearCheckoutCartItems(order);
    }

    private void clearCheckoutCartItems(Order order) {
        if (order.getItems().isEmpty()) return;
        Cart cart = carts.findByUserIdAndStatus(order.getUser().getId(), "ACTIVE").orElse(null);
        if (cart == null) return;

        for (OrderItem orderItem : order.getItems()) {
            for (Iterator<CartItem> items = cart.getItems().iterator(); items.hasNext();) {
                CartItem cartItem = items.next();
                if (!sameCartLine(cartItem, orderItem)) continue;
                int remainingQuantity = cartItem.getQuantity() - orderItem.getQuantity();
                if (remainingQuantity > 0) cartItem.setQuantity(remainingQuantity);
                else items.remove();
                break;
            }
        }
    }

    private void addHistory(Order order, String status, String note) {
        addHistory(order, status, note, null);
    }

    private void addHistory(Order order, String status, String note, User changedBy) {
        OrderStatusHistory history = new OrderStatusHistory();
        history.setOrder(order);
        history.setStatus(status);
        history.setNote(note);
        history.setChangedBy(changedBy);
        order.getHistory().add(history);
    }

    private boolean sameCartLine(CartItem cartItem, OrderItem orderItem) {
        return Objects.equals(cartItem.getVariant().getId(), orderItem.getVariant().getId())
                && Objects.equals(cartItem.getPrescription(), orderItem.getPrescription())
                && Objects.equals(cartItem.getSelectedLensCodes(), orderItem.getSelectedLensCodes());
    }

    private void enqueuePaymentFailure(Order order) {
        notifications.enqueueSms("order:" + order.getId() + ":PAYMENT_FAILED", "PAYMENT_FAILED",
                order, Map.of("VAR1", order.getOrderNumber()));
    }

    private void requireOrderAmount(Payment payment) {
        if (payment.getAmount() == null || payment.getOrder().getTotalAmount() == null
                || payment.getAmount().compareTo(payment.getOrder().getTotalAmount()) != 0) {
            throw new ApiException(HttpStatus.CONFLICT, "PAYMENT_AMOUNT_MISMATCH",
                    "Payment amount does not match the saved order total.");
        }
    }

    private PaymentResponse paymentResponse(Payment payment) {
        return new PaymentResponse(payment.getId(), payment.getProvider(), payment.getProviderOrderId(),
                payment.getStatus(), payment.getAmount(), payment.getCurrency(), payment.isSignatureVerified());
    }

    private String sign(String value, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("Payment signing unavailable", exception);
        }
    }

    private boolean constantTime(String actual, String expected) {
        return actual != null && MessageDigest.isEqual(actual.getBytes(StandardCharsets.UTF_8),
                expected.getBytes(StandardCharsets.UTF_8));
    }

    private String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("Webhook hashing unavailable", exception);
        }
    }
}
