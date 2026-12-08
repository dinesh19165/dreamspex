package com.dreamspex.notification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.mock.env.MockEnvironment;

class SmsPropertiesTest {
    @Test
    void loadsMultiplePromotionalTemplatesFromEnvironmentWithoutTrimmingApprovedBodies() {
        MockEnvironment environment = new MockEnvironment();
        environment.getPropertySources().addFirst(new MapPropertySource("test", Map.of(
                "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATES",
                "[{\"id\":\"promo-approved-1\",\"body\":\"  Offer for {{name}}  \"},"
                        + "{\"id\":\"promo-approved-2\",\"body\":\"New arrivals for {{name}}\"}]")));

        SmsProperties properties = new SmsProperties();
        properties.setEnvironment(environment);

        var templates = properties.configuredPromotionalTemplates();
        assertEquals(2, templates.size());
        assertEquals("promo-approved-1", templates.get(0).getId());
        assertEquals("  Offer for {{name}}  ", templates.get(0).getBody());
        assertEquals("promo-approved-2", templates.get(1).getId());
    }

    @Test
    void bindsJsonTemplateEnvironmentVariableWithoutTreatingItAsAListProperty() {
        MockEnvironment environment = new MockEnvironment();
        String configuredTemplates = "[{\"id\":\"promo-approved-1\",\"body\":\"Offer for {{name}}\"}]";
        environment.getPropertySources().addFirst(new MapPropertySource("yaml", Map.of(
                "dreamspex.sms.promotional-templates-json", configuredTemplates)));
        environment.getPropertySources().addLast(new SystemEnvironmentPropertySource("test", Map.of(
                "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATES",
                configuredTemplates)));

        SmsProperties properties = assertDoesNotThrow(() -> Binder.get(environment)
                .bind("dreamspex.sms", Bindable.of(SmsProperties.class)).get());
        properties.setEnvironment(environment);
        assertEquals("promo-approved-1",
                properties.configuredPromotionalTemplates().get(0).getId());
    }

    @Test
    void bindsExistingWidgetCredentialsFromEnvironmentVariables() {
        MockEnvironment environment = new MockEnvironment();
        environment.getPropertySources().addFirst(new SystemEnvironmentPropertySource("test", Map.of(
                "DREAMSPEX_SMS_MSG91_WIDGET_ID", "widget-test",
                "DREAMSPEX_SMS_MSG91_WIDGET_AUTH_TOKEN", "widget-token-test")));

        SmsProperties properties = Binder.get(environment)
                .bind("dreamspex.sms", Bindable.of(SmsProperties.class)).get();

        assertEquals("widget-test", properties.getMsg91WidgetId());
        assertEquals("widget-token-test", properties.getMsg91WidgetAuthToken());
    }

    @Test
    void bindsExplicitWidgetConfigurationProperties() {
        MockEnvironment environment = new MockEnvironment();
        environment.getPropertySources().addFirst(new MapPropertySource("application-yaml", Map.of(
                "dreamspex.sms.msg91-widget-id", "widget-from-yaml",
                "dreamspex.sms.msg91-widget-auth-token", "widget-token-from-yaml")));

        SmsProperties properties = Binder.get(environment)
                .bind("dreamspex.sms", Bindable.of(SmsProperties.class)).get();

        assertEquals("widget-from-yaml", properties.getMsg91WidgetId());
        assertEquals("widget-token-from-yaml", properties.getMsg91WidgetAuthToken());
    }

    @Test
    void resolvesDeliveryOtpTemplateFromExistingEnvironmentKey() {
        MockEnvironment environment = new MockEnvironment();
        environment.getPropertySources().addFirst(new MapPropertySource("test", Map.of(
                "DREAMSPEX_SMS_TEMPLATES_DELIVERY_OTP", "delivery-template-test")));
        SmsProperties properties = new SmsProperties();
        properties.setEnvironment(environment);

        assertEquals("delivery-template-test", properties.templateId("DELIVERY_OTP"));
    }

    @Test
    void usesLegacyMsg91TemplateIdOnlyWhenPromotionalTemplateIdIsUnset() {
        MockEnvironment environment = new MockEnvironment();
        environment.getPropertySources().addFirst(new SystemEnvironmentPropertySource("test", Map.of(
                "DREAMSPEX_SMS_MSG91_TEMPLATE_ID", "6b10f3bf1ab1caf25f0dc006")));
        SmsProperties properties = new SmsProperties();
        properties.setEnvironment(environment);

        assertEquals("6b10f3bf1ab1caf25f0dc006", properties.getPromotionalTemplateId());
    }

    @Test
    void prefersDedicatedPromotionalTemplateIdOverLegacyMsg91TemplateId() {
        MockEnvironment environment = new MockEnvironment();
        environment.getPropertySources().addFirst(new SystemEnvironmentPropertySource("test", Map.of(
                "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATE_ID", "promo-approved",
                "DREAMSPEX_SMS_MSG91_TEMPLATE_ID", "legacy-template")));
        SmsProperties properties = new SmsProperties();
        properties.setEnvironment(environment);

        assertEquals("promo-approved", properties.getPromotionalTemplateId());
    }
}
