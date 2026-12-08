package com.dreamspex.notification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;

import java.net.SocketTimeoutException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class Msg91SmsGatewayTest {
    @Test
    void sendsOnlyTheApprovedFlowTemplateAndItsVariables() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("authkey", "test-auth-key"))
                .andExpect(jsonPath("$.template_id").value("approved-flow"))
                .andExpect(jsonPath("$.recipients[0].mobiles").value("919876543210"))
                .andExpect(jsonPath("$.recipients[0].VAR1").value("DS-1"))
                .andRespond(withSuccess("{\"type\":\"success\",\"request_id\":\"msg-123\"}",
                        MediaType.APPLICATION_JSON));

        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);
        SmsSubmission submission = gateway.send("+919876543210", "approved-flow", Map.of("VAR1", "DS-1"));

        assertEquals("MSG91", submission.provider());
        assertEquals("msg-123", submission.requestId());
        assertEquals(200, submission.httpStatus());
        assertEquals("{\"type\":\"success\",\"request_id\":\"msg-123\"}", submission.responseBody());
        assertNotNull(submission.submittedAt());
        server.verify();
    }

    @Test
    void sendsDeliveryOtpAsTheOnlyTemplateVariable() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.template_id").value("delivery-approved"))
                .andExpect(content().json(
                        "{\"template_id\":\"delivery-approved\",\"recipients\":[{\"mobiles\":\"919876543210\",\"number\":\"654321\"}]}",
                        true))
                .andRespond(withSuccess("{\"type\":\"success\",\"request_id\":\"delivery-msg-123\"}",
                        MediaType.APPLICATION_JSON));

        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);
        gateway.send("+919876543210", "delivery-approved", Map.of("number", "654321"));

        server.verify();
    }

    @Test
    void acceptsMsg91SuccessMessageAsRequestId() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andRespond(withSuccess("{\"message\":\"366c636e655475526a396163\",\"type\":\"success\"}",
                        MediaType.APPLICATION_JSON));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        SmsSubmission submission = gateway.send("+919876543210", "approved-flow", Map.of());

        assertEquals("366c636e655475526a396163", submission.requestId());
        assertEquals("success", submission.responseType());
        assertEquals(200, submission.httpStatus());
        assertNotNull(submission.submittedAt());
        server.verify();
    }

    @Test
    void sendsInternationalNumbersWithCountryCode() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.recipients[0].mobiles").value("14155550123"))
                .andRespond(withSuccess("{\"type\":\"success\",\"request_id\":\"msg-intl\"}",
                        MediaType.APPLICATION_JSON));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        assertEquals("msg-intl",
                gateway.send("+14155550123", "approved-flow", Map.of("VAR1", "DS-1")).requestId());
        server.verify();
    }

    @Test
    void preservesHttpFailureEvidenceAndRedactsTheRecipientNumber() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                        .body("{\"type\":\"error\",\"message\":\"Bad request for 919876543210\"}")
                        .contentType(MediaType.APPLICATION_JSON));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        SmsProviderException exception = assertThrows(SmsProviderException.class,
                () -> gateway.send("+919876543210", "approved-flow", Map.of()));

        assertEquals(400, exception.getHttpStatus());
        assertFalse(exception.isRetryable());
        assertFalse(exception.getProviderResponse().contains("919876543210"));
        assertEquals("{\"type\":\"error\",\"message\":\"Bad request for ******3210\"}",
                exception.getProviderResponse());
        server.verify();
    }

    @Test
    void rejectsSuccessfulHttpResponsesWithoutRequestIdentifier() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andRespond(withSuccess("{\"type\":\"success\"}", MediaType.APPLICATION_JSON));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        SmsProviderException exception = assertThrows(SmsProviderException.class,
                () -> gateway.send("+919876543210", "approved-flow", Map.of()));

        assertEquals(200, exception.getHttpStatus());
        assertEquals("{\"type\":\"success\"}", exception.getProviderResponse());
        server.verify();
    }

    @Test
    void rejectsHttp200WithTypeErrorWithoutRetrying() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andRespond(withSuccess("{\"type\":\"error\",\"message\":\"Invalid template\"}",
                        MediaType.APPLICATION_JSON));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        SmsProviderException exception = assertThrows(SmsProviderException.class,
                () -> gateway.send("+919876543210", "approved-flow", Map.of()));

        assertEquals(200, exception.getHttpStatus());
        assertFalse(exception.isRetryable());
        server.verify();
    }

    @Test
    void keepsServerErrorsRetryable() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE)
                        .body("{\"type\":\"error\",\"message\":\"Temporary failure\"}")
                        .contentType(MediaType.APPLICATION_JSON));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        SmsProviderException exception = assertThrows(SmsProviderException.class,
                () -> gateway.send("+919876543210", "approved-flow", Map.of()));

        assertEquals(503, exception.getHttpStatus());
        assertTrue(exception.isRetryable());
        server.verify();
    }

    @Test
    void keepsNetworkTimeoutsRetryable() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andRespond(withException(new SocketTimeoutException("Read timed out")));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        SmsProviderException exception = assertThrows(SmsProviderException.class,
                () -> gateway.send("+919876543210", "approved-flow", Map.of()));

        assertTrue(exception.isRetryable());
        assertNull(exception.getHttpStatus());
        server.verify();
    }

    @Test
    void retainsLegacyOtpAcceptanceForResponsesWithoutTypeWhenTheyIncludeAnId() {
        SmsProperties properties = new SmsProperties();
        properties.setMsg91AuthKey("test-auth-key");
        properties.setMsg91FlowUrl("https://msg91.test/flow");
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://msg91.test/flow"))
                .andRespond(withSuccess("{\"request_id\":\"legacy-otp-123\"}", MediaType.APPLICATION_JSON));
        Msg91SmsGateway gateway = new Msg91SmsGateway(builder, properties);

        SmsSubmission submission = gateway.send("+919876543210", "approved-flow", Map.of());

        assertEquals("legacy-otp-123", submission.requestId());
        assertEquals("", submission.responseType());
        server.verify();
    }

    @Test
    void localProfileSelectsMsg91WhenExplicitlyConfigured() {
        SmsProperties properties = new SmsProperties();
        properties.setProvider("msg91");
        properties.setMsg91AuthKey("test-auth-key");
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local");

        SmsGateway gateway = new SmsConfiguration().smsGateway(RestClient.builder(), properties, environment);

        assertInstanceOf(Msg91SmsGateway.class, gateway);
    }

    @Test
    void localProfileSelectsMockOnlyWhenExplicitlyConfigured() {
        SmsProperties properties = new SmsProperties();
        properties.setProvider("mock");
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local");

        SmsGateway gateway = new SmsConfiguration().smsGateway(RestClient.builder(), properties, environment);

        assertInstanceOf(MockSmsGateway.class, gateway);
    }

    @Test
    void rejectsMockOutsideLocalProfiles() {
        SmsProperties properties = new SmsProperties();
        properties.setProvider("mock");
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("production");

        IllegalStateException exception = assertThrows(IllegalStateException.class,
                () -> new SmsConfiguration().smsGateway(RestClient.builder(), properties, environment));

        assertEquals("DREAMSPEX_SMS_PROVIDER=mock is allowed only with local, dev, or test profiles.",
                exception.getMessage());
    }

    @Test
    void refusesToStartWithoutAnExplicitProvider() {
        SmsProperties properties = new SmsProperties();
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local");

        IllegalStateException exception = assertThrows(IllegalStateException.class,
                () -> new SmsConfiguration().smsGateway(RestClient.builder(), properties, environment));

        assertEquals("Set DREAMSPEX_SMS_PROVIDER=msg91, or set it to mock only with local, dev, or test profiles.",
                exception.getMessage());
    }

    @Test
    void refusesMsg91StartupWithoutTheAccountAuthkey() {
        SmsProperties properties = new SmsProperties();
        properties.setProvider("msg91");
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local");

        IllegalStateException exception = assertThrows(IllegalStateException.class,
                () -> new SmsConfiguration().smsGateway(RestClient.builder(), properties, environment));

        assertEquals("DREAMSPEX_SMS_MSG91_AUTH_KEY is required when MSG91 SMS is enabled.",
                exception.getMessage());
    }
}
