package com.dreamspex.payment;


import com.dreamspex.auth.entity.User;
import com.dreamspex.notification.NotificationService;
import com.dreamspex.order.OrderRepository;
import com.dreamspex.order.Order;
import com.dreamspex.order.OrderItem;
import com.dreamspex.order.OrderDtos.PaymentFailureRequest;
import com.dreamspex.order.OrderDtos.PaymentResponse;
import com.dreamspex.order.OrderDtos.PaymentVerificationRequest;
import com.dreamspex.security.CurrentUser;
import com.dreamspex.catalog.entity.ProductVariant;
import com.dreamspex.catalog.repository.ProductVariantRepository;
import com.dreamspex.shopping.entity.Cart;
import com.dreamspex.shopping.entity.CartItem;
import com.dreamspex.shopping.repository.CartRepository;
import com.dreamspex.returns.ReturnRefundProcessor;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import com.dreamspex.common.ApiException;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.HexFormat;
import java.time.Instant;
import org.json.JSONObject;

@ExtendWith(MockitoExtension.class)
class PaymentServiceTest {
    @Mock CurrentUser current;
    @Mock OrderRepository orders;
    @Mock CartRepository carts;
    @Mock PaymentRepository payments;
    @Mock PaymentWebhookEventRepository events;
    @Mock NotificationService notifications;
    @Mock RazorpayGateway razorpay;
    @Mock ReturnRefundProcessor returnRefundProcessor;
    @Mock ProductVariantRepository variants;

    @Test
    void razorpayOrderUsesTheSavedOrderPayableAmount() {
        User user = new User();
        Order order = order(user);
        when(current.require(any())).thenReturn(user);
        when(orders.findByIdAndUserIdForUpdate("order-id", user.getId())).thenReturn(Optional.of(order));
        when(payments.findByProviderAndOrderId("RAZORPAY_TEST", order.getId())).thenReturn(Optional.empty());
        when(razorpay.createOrder("DS-1", order.getTotalAmount(), "INR")).thenReturn("provider-order");
        when(payments.save(any(Payment.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var response = service().create(auth(), "order-id");

        assertEquals(order.getTotalAmount(), response.payment().amount());
        verify(razorpay).createOrder("DS-1", order.getTotalAmount(), "INR");
    }

    @Test
    void retryReusesExistingPaymentForTheSameOrder() {
        User user = new User();
        Order order = order(user);
        Payment payment = payment(order);
        payment.setStatus("FAILED");
        Instant originalDeadline = Instant.now().plusSeconds(600);
        order.setPaymentExpiresAt(originalDeadline);
        when(current.require(any())).thenReturn(user);
        when(orders.findByIdAndUserIdForUpdate("order-id", user.getId())).thenReturn(Optional.of(order));
        when(payments.findByProviderAndOrderId("RAZORPAY_TEST", order.getId())).thenReturn(Optional.of(payment));

        var response = service().create(auth(), "order-id");

        assertEquals("order_1", response.payment().providerOrderId());
        assertEquals("CREATED", response.payment().status());
        assertEquals("PENDING", order.getPaymentStatus());
        assertEquals(originalDeadline, order.getPaymentExpiresAt());
        verify(razorpay, never()).createOrder(anyString(), any(), anyString());
        verify(payments).save(payment);
    }

    @Test
    void existingPaymentMustMatchTheSavedOrderTotal() {
        User user = new User();
        Order order = order(user);
        Payment payment = payment(order);
        payment.setAmount(new java.math.BigDecimal("10.98"));
        when(current.require(any())).thenReturn(user);
        when(orders.findByIdAndUserIdForUpdate("order-id", user.getId())).thenReturn(Optional.of(order));
        when(payments.findByProviderAndOrderId("RAZORPAY_TEST", order.getId())).thenReturn(Optional.of(payment));

        ApiException error = assertThrows(ApiException.class, () -> service().create(auth(), "order-id"));

        assertEquals("PAYMENT_AMOUNT_MISMATCH", error.code());
        verifyNoInteractions(razorpay);
    }

    @Test
    void invalidWebhookSignatureIsRejected() {
        PaymentService service = new PaymentService(current, orders, carts, payments, events,
                new PaymentProperties("RAZORPAY_TEST", "key", "secret", "webhook-secret"),
                new ObjectMapper(), notifications, razorpay, returnRefundProcessor, variants);

        ApiException error = assertThrows(ApiException.class,
                () -> service.webhook("wrong", "event-1", "{}"));

        assertEquals("INVALID_PAYMENT_SIGNATURE", error.code());
    }

    @Test
    void duplicateWebhookCallbackDoesNotProcessPaymentAgain() throws Exception {
        String payload = "{\"event\":\"payment.captured\"}";
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-1")).thenReturn(true);

        PaymentResponse response = service().webhook(signature(payload, "webhook-secret"), "event-1", payload);

        assertEquals("DUPLICATE", response.status());
        verifyNoInteractions(payments, notifications, razorpay);
    }

    @Test
    void verifiedProcessedRefundWebhookUpdatesMatchingPartialRefund() throws Exception {
        String payload = """
                {"event":"refund.processed","payload":{"refund":{"entity":{
                  "id":"rfnd_1","payment_id":"pay_1","amount":4500,"currency":"INR",
                  "status":"processed","receipt":"ret_partial","created_at":1793790000
                }}}}
                """;
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-refund-1")).thenReturn(false);
        when(events.save(any(PaymentWebhookEvent.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(returnRefundProcessor.handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_1"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("processed"), eq("ret_partial"), any())).thenReturn(true);

        PaymentResponse response = service().webhook(signature(payload, "webhook-secret"),
                "event-refund-1", payload);

        assertEquals("REFUND_EVENT", response.status());
        verify(returnRefundProcessor).handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_1"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("processed"), eq("ret_partial"), any());
    }

    @Test
    void duplicateRefundWebhookIsIgnoredAfterSignatureVerification() throws Exception {
        String payload = """
                {"event":"refund.failed","payload":{"refund":{"entity":{
                  "id":"rfnd_1","payment_id":"pay_1","amount":4500,"currency":"INR",
                  "status":"failed","receipt":"ret_partial"
                }}}}
                """;
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-refund-duplicate")).thenReturn(true);

        PaymentResponse response = service().webhook(signature(payload, "webhook-secret"),
                "event-refund-duplicate", payload);

        assertEquals("DUPLICATE", response.status());
        verifyNoInteractions(returnRefundProcessor);
    }

    @Test
    void verifiedFailedRefundWebhookIsForwardedForFailureHandling() throws Exception {
        String payload = """
                {"event":"refund.failed","payload":{"refund":{"entity":{
                  "id":"rfnd_failed","payment_id":"pay_1","amount":4500,"currency":"INR",
                  "status":"failed","receipt":"ret_partial","created_at":1793790000
                }}}}
                """;
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-refund-failed")).thenReturn(false);
        when(events.save(any(PaymentWebhookEvent.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(returnRefundProcessor.handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_failed"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("failed"), eq("ret_partial"), any())).thenReturn(true);

        PaymentResponse response = service().webhook(signature(payload, "webhook-secret"),
                "event-refund-failed", payload);

        assertEquals("REFUND_EVENT", response.status());
        verify(returnRefundProcessor).handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_failed"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("failed"), eq("ret_partial"), any());
    }

    @Test
    void delayedRefundEventUsesVerifiedEntityStatusForReconciliation() throws Exception {
        String payload = """
                {"event":"refund.created","payload":{"refund":{"entity":{
                  "id":"rfnd_delayed","payment_id":"pay_1","amount":4500,"currency":"INR",
                  "status":"processed","receipt":"ret_partial"
                }}}}
                """;
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-refund-delayed")).thenReturn(false);
        when(events.save(any(PaymentWebhookEvent.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(returnRefundProcessor.handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_delayed"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("processed"), eq("ret_partial"), any())).thenReturn(true);

        PaymentResponse response = service().webhook(signature(payload, "webhook-secret"),
                "event-refund-delayed", payload);

        assertEquals("REFUND_EVENT", response.status());
        verify(returnRefundProcessor).handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_delayed"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("processed"), eq("ret_partial"), any());
    }

    @Test
    void outOfOrderRefundEventUsesCurrentEntityStatus() throws Exception {
        String payload = """
                {"event":"refund.processed","payload":{"refund":{"entity":{
                  "id":"rfnd_pending","payment_id":"pay_1","amount":4500,"currency":"INR",
                  "status":"pending","receipt":"ret_partial"
                }}}}
                """;
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-refund-out-of-order")).thenReturn(false);
        when(events.save(any(PaymentWebhookEvent.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(returnRefundProcessor.handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_pending"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("pending"), eq("ret_partial"), any())).thenReturn(true);

        PaymentResponse response = service().webhook(signature(payload, "webhook-secret"),
                "event-refund-out-of-order", payload);

        assertEquals("REFUND_EVENT", response.status());
        verify(returnRefundProcessor).handleGatewayEvent(eq("RAZORPAY_TEST"), eq("rfnd_pending"), eq("pay_1"),
                eq(4500L), eq("INR"), eq("pending"), eq("ret_partial"), any());
    }

    @Test
    void unknownRefundEventIsAcknowledgedAndDeduplicatedWithoutReconciliation() throws Exception {
        String payload = "{\"event\":\"refund.updated\"}";
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-refund-unknown")).thenReturn(false);
        when(events.save(any(PaymentWebhookEvent.class))).thenAnswer(invocation -> invocation.getArgument(0));

        PaymentResponse response = service().webhook(signature(payload, "webhook-secret"),
                "event-refund-unknown", payload);

        assertEquals("REFUND_EVENT_IGNORED", response.status());
        verify(events).save(any(PaymentWebhookEvent.class));
        verifyNoInteractions(returnRefundProcessor);
    }

    @Test
    void unsupportedRefundStatusIsRejectedWithoutRecordingOrReconciling() throws Exception {
        String payload = """
                {"event":"refund.processed","payload":{"refund":{"entity":{
                  "id":"rfnd_unknown","payment_id":"pay_1","amount":4500,"currency":"INR",
                  "status":"authorized","receipt":"ret_partial"
                }}}}
                """;
        when(events.existsByProviderAndEventId("RAZORPAY_TEST", "event-refund-invalid-status")).thenReturn(false);

        ApiException error = assertThrows(ApiException.class,
                () -> service().webhook(signature(payload, "webhook-secret"),
                        "event-refund-invalid-status", payload));

        assertEquals("INVALID_REFUND_STATUS", error.code());
        verify(events, never()).save(any(PaymentWebhookEvent.class));
        verifyNoInteractions(returnRefundProcessor);
    }

    @Test
    void refundWebhookRejectsInvalidSignature() {
        ApiException error = assertThrows(ApiException.class,
                () -> service().webhook("invalid", "event-refund-bad", "{\"event\":\"refund.processed\"}"));

        assertEquals("INVALID_PAYMENT_SIGNATURE", error.code());
        verifyNoInteractions(returnRefundProcessor);
    }

    @Test
    void successfulVerificationCapturesMatchingPayment() throws Exception {
        User user = new User();
        Order order = order(user);
        Payment payment = payment(order);
        when(current.require(any())).thenReturn(user);
        when(payments.findByProviderAndProviderOrderId("RAZORPAY_TEST", "order_1")).thenReturn(Optional.of(payment));
        when(payments.findByProviderAndProviderPaymentId("RAZORPAY_TEST", "pay_1")).thenReturn(Optional.empty());
        when(orders.findByIdForUpdate(order.getId())).thenReturn(Optional.of(order));
        when(razorpay.fetchPayment("pay_1")).thenReturn(new RazorpayGateway.RazorpayPayment("order_1", 1099, "INR", "captured"));
        when(payments.save(payment)).thenReturn(payment);

        PaymentResponse response = service().verify(auth(), order.getId(),
                new PaymentVerificationRequest("order_1", "pay_1", signature("order_1|pay_1")));

        assertEquals("CAPTURED", response.status());
        assertEquals("PAID", order.getStatus());
        assertEquals(1, order.getHistory().size());
        assertEquals("PAID", order.getHistory().get(0).getStatus());
        assertEquals("Payment confirmed", order.getHistory().get(0).getNote());
        verify(payments).save(payment);
    }

    @Test
    void successfulVerificationRemovesPurchasedCartLineOnlyOnce() throws Exception {
        User user = new User();
        Order order = order(user);
        Payment payment = payment(order);
        ProductVariant orderedVariant = new ProductVariant();
        orderedVariant.setId("ordered-variant");
        ProductVariant otherVariant = new ProductVariant();
        otherVariant.setId("other-variant");
        Cart cart = new Cart();
        cart.setUser(user);
        CartItem orderedCartItem = cartItem(cart, orderedVariant, 2);
        CartItem otherCartItem = cartItem(cart, otherVariant, 1);
        cart.getItems().addAll(java.util.List.of(orderedCartItem, otherCartItem));
        OrderItem orderItem = new OrderItem();
        orderItem.setOrder(order);
        orderItem.setVariant(orderedVariant);
        orderItem.setQuantity(2);
        order.getItems().add(orderItem);
        orderedVariant.setQuantity(2);
        orderedVariant.setReservedQuantity(2);
        when(current.require(any())).thenReturn(user);
        when(payments.findByProviderAndProviderOrderId("RAZORPAY_TEST", "order_1")).thenReturn(Optional.of(payment));
        when(payments.findByProviderAndProviderPaymentId("RAZORPAY_TEST", "pay_1")).thenReturn(Optional.empty());
        when(orders.findByIdForUpdate(order.getId())).thenReturn(Optional.of(order));
        when(variants.findWithLockById("ordered-variant")).thenReturn(Optional.of(orderedVariant));
        when(razorpay.fetchPayment("pay_1")).thenReturn(new RazorpayGateway.RazorpayPayment("order_1", 1099, "INR", "captured"));
        when(payments.save(payment)).thenReturn(payment);
        when(carts.findByUserIdAndStatus(user.getId(), "ACTIVE")).thenReturn(Optional.of(cart));

        service().verify(auth(), order.getId(),
                new PaymentVerificationRequest("order_1", "pay_1", signature("order_1|pay_1")));

        assertEquals(1, cart.getItems().size());
        assertEquals(otherCartItem, cart.getItems().get(0));
        service().verify(auth(), order.getId(),
                new PaymentVerificationRequest("order_1", "pay_1", "duplicate callback"));
        assertEquals(1, cart.getItems().size());
        assertEquals(0, orderedVariant.getQuantity());
        assertEquals(0, orderedVariant.getReservedQuantity());
        verify(carts).findByUserIdAndStatus(user.getId(), "ACTIVE");
    }

    @Test
    void expiryReleasesOnlyTheOrderReservationAndItsMatchingCartQuantity() {
        User user = new User();
        Order order = order(user);
        order.setPaymentExpiresAt(Instant.now().minusSeconds(1));
        ProductVariant orderedVariant = new ProductVariant();
        orderedVariant.setId("ordered-variant");
        orderedVariant.setQuantity(5);
        orderedVariant.setReservedQuantity(2);
        ProductVariant otherVariant = new ProductVariant();
        otherVariant.setId("other-variant");
        Cart cart = new Cart();
        cart.setUser(user);
        CartItem orderedCartItem = cartItem(cart, orderedVariant, 3);
        CartItem otherCartItem = cartItem(cart, otherVariant, 1);
        cart.getItems().addAll(java.util.List.of(orderedCartItem, otherCartItem));
        OrderItem orderItem = new OrderItem();
        orderItem.setOrder(order);
        orderItem.setVariant(orderedVariant);
        orderItem.setQuantity(2);
        order.getItems().add(orderItem);
        Payment payment = payment(order);
        when(orders.findExpiredPendingPaymentIds(any())).thenReturn(java.util.List.of(order.getId()));
        when(orders.findByIdForUpdate(order.getId())).thenReturn(Optional.of(order));
        when(payments.findAllByOrderId(order.getId())).thenReturn(java.util.List.of(payment));
        when(variants.findWithLockById("ordered-variant")).thenReturn(Optional.of(orderedVariant));
        when(carts.findByUserIdAndStatus(user.getId(), "ACTIVE")).thenReturn(Optional.of(cart));

        service().expirePendingPayments();

        assertEquals("CANCELLED", order.getStatus());
        assertEquals("EXPIRED", order.getPaymentStatus());
        assertEquals("EXPIRED", payment.getStatus());
        assertEquals(5, orderedVariant.getQuantity());
        assertEquals(0, orderedVariant.getReservedQuantity());
        assertEquals(2, cart.getItems().size());
        assertEquals(true, cart.getItems().contains(otherCartItem));
        assertEquals(true, cart.getItems().contains(orderedCartItem));
        assertEquals(1, orderedCartItem.getQuantity());
    }

    @Test
    void capturedPaymentAfterExpiryIsRefundedWithoutDeductingStock() throws Exception {
        User user = new User();
        Order order = order(user);
        order.setPaymentExpiresAt(Instant.now().minusSeconds(1));
        ProductVariant variant = new ProductVariant();
        variant.setId("ordered-variant");
        variant.setQuantity(3);
        variant.setReservedQuantity(1);
        OrderItem item = new OrderItem();
        item.setOrder(order);
        item.setVariant(variant);
        item.setQuantity(1);
        order.getItems().add(item);
        Payment payment = payment(order);
        when(current.require(any())).thenReturn(user);
        when(payments.findByProviderAndProviderOrderId("RAZORPAY_TEST", "order_1"))
                .thenReturn(Optional.of(payment));
        when(payments.findByProviderAndProviderPaymentId("RAZORPAY_TEST", "pay_1"))
                .thenReturn(Optional.empty());
        when(razorpay.fetchPayment("pay_1"))
                .thenReturn(new RazorpayGateway.RazorpayPayment("order_1", 1099, "INR", "captured"));
        when(orders.findByIdForUpdate(order.getId())).thenReturn(Optional.of(order));
        when(variants.findWithLockById("ordered-variant")).thenReturn(Optional.of(variant));
        when(razorpay.createOrFindRefund("pay_1", payment.getAmount(), "late" + order.getId()))
                .thenReturn(new RazorpayGateway.RazorpayRefund("refund-1", 1099, "processed",
                        "late" + order.getId()));
        when(payments.save(payment)).thenReturn(payment);

        PaymentResponse response = service().verify(auth(), order.getId(),
                new PaymentVerificationRequest("order_1", "pay_1", signature("order_1|pay_1")));

        assertEquals("REFUNDED", response.status());
        assertEquals("CANCELLED", order.getStatus());
        assertEquals("EXPIRED", order.getPaymentStatus());
        assertEquals(3, variant.getQuantity());
        assertEquals(0, variant.getReservedQuantity());
        verify(razorpay).createOrFindRefund("pay_1", payment.getAmount(), "late" + order.getId());
    }

    @Test
    void invalidSignatureIsRejected() {
        Payment payment = payment(order(new User()));
        when(current.require(any())).thenReturn(payment.getOrder().getUser());
        when(payments.findByProviderAndProviderOrderId("RAZORPAY_TEST", "order_1")).thenReturn(Optional.of(payment));

        ApiException error = assertThrows(ApiException.class, () -> service().verify(auth(), payment.getOrder().getId(),
                new PaymentVerificationRequest("order_1", "pay_1", "invalid")));

        assertEquals("INVALID_PAYMENT_SIGNATURE", error.code());
        verifyNoInteractions(razorpay);
    }

    @Test
    void amountMismatchIsRejected() {
        Payment payment = payment(order(new User()));
        when(current.require(any())).thenReturn(payment.getOrder().getUser());
        when(payments.findByProviderAndProviderOrderId("RAZORPAY_TEST", "order_1")).thenReturn(Optional.of(payment));
        when(payments.findByProviderAndProviderPaymentId("RAZORPAY_TEST", "pay_1")).thenReturn(Optional.empty());
        when(razorpay.fetchPayment("pay_1")).thenReturn(new RazorpayGateway.RazorpayPayment("order_1", 1000, "INR", "captured"));

        ApiException error = assertThrows(ApiException.class, () -> service().verify(auth(), payment.getOrder().getId(),
                new PaymentVerificationRequest("order_1", "pay_1", signature("order_1|pay_1"))));

        assertEquals("PAYMENT_MISMATCH", error.code());
    }

    @Test
    void duplicateVerificationIsIdempotentForSamePayment() {
        Payment payment = payment(order(new User()));
        payment.setProviderPaymentId("pay_1");
        payment.setStatus("CAPTURED");
        when(current.require(any())).thenReturn(payment.getOrder().getUser());
        when(payments.findByProviderAndProviderOrderId("RAZORPAY_TEST", "order_1")).thenReturn(Optional.of(payment));

        PaymentResponse response = service().verify(auth(), payment.getOrder().getId(),
                new PaymentVerificationRequest("order_1", "pay_1", "unused"));

        assertEquals("CAPTURED", response.status());
        verifyNoInteractions(razorpay);
    }

    @Test
    void failedPaymentUpdatesPaymentWithoutMarkingOrderPaid() {
        Payment payment = payment(order(new User()));
        when(current.require(any())).thenReturn(payment.getOrder().getUser());
        when(payments.findByProviderAndProviderOrderId("RAZORPAY_TEST", "order_1")).thenReturn(Optional.of(payment));
        when(orders.findByIdForUpdate(payment.getOrder().getId())).thenReturn(Optional.of(payment.getOrder()));
        when(payments.save(payment)).thenReturn(payment);

        PaymentResponse response = service().failed(auth(), payment.getOrder().getId(),
                new PaymentFailureRequest("order_1", "pay_1"));

        assertEquals("FAILED", response.status());
        assertEquals("FAILED", payment.getOrder().getPaymentStatus());
        verify(payments).save(payment);
        verifyNoInteractions(carts);
    }

    @Test
    void razorpayStringFieldsAreReadWithoutCharArrayCast() {
        com.razorpay.Payment providerPayment = new com.razorpay.Payment(new JSONObject()
                .put("id", "pay_1")
                .put("order_id", "order_1")
                .put("amount", "1099")
                .put("currency", "INR")
                .put("status", "captured"));

        RazorpayGateway.RazorpayPayment result =
                RazorpayGateway.toRazorpayPayment("pay_1", providerPayment);

        assertEquals("order_1", result.orderId());
        assertEquals(1099L, result.amount());
        assertEquals("INR", result.currency());
        assertEquals("captured", result.status());
    }

    private PaymentService service() {
        return new PaymentService(current, orders, carts, payments, events,
                new PaymentProperties("RAZORPAY_TEST", "key", "secret", "webhook-secret"),
                new ObjectMapper(), notifications, razorpay, returnRefundProcessor, variants);
    }

    private UsernamePasswordAuthenticationToken auth() {
        return new UsernamePasswordAuthenticationToken("customer", null);
    }

    private Order order(User user) {
        Order order = new Order();
        order.setUser(user);
        order.setOrderNumber("DS-1");
        order.setTotalAmount(new java.math.BigDecimal("10.99"));
        return order;
    }

    private Payment payment(Order order) {
        Payment payment = new Payment();
        payment.setOrder(order);
        payment.setProvider("RAZORPAY_TEST");
        payment.setProviderOrderId("order_1");
        payment.setAmount(new java.math.BigDecimal("10.99"));
        return payment;
    }

    private CartItem cartItem(Cart cart, ProductVariant variant, int quantity) {
        CartItem item = new CartItem();
        item.setCart(cart);
        item.setVariant(variant);
        item.setQuantity(quantity);
        item.setUnitPriceSnapshot(new java.math.BigDecimal("10.99"));
        return item;
    }

    private String signature(String value) throws Exception {
        return signature(value, "secret");
    }

    private String signature(String value, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
    }
}
