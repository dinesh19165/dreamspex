package com.dreamspex.notification;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.EnvironmentAware;
import org.springframework.core.env.Environment;
import org.springframework.boot.context.properties.ConfigurationProperties;
import java.util.List;

@ConfigurationProperties(prefix = "dreamspex.sms")
public class SmsProperties implements EnvironmentAware {
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private String provider = "";
    private String msg91AuthKey = "";
    private String msg91FlowUrl = "https://control.msg91.com/api/v5/flow/";
    private String msg91WidgetId = "";
    private String msg91WidgetAuthToken = "";
    private String promotionalTemplateId = "";
    private String promotionalTemplateBody = "";
    private String promotionalTemplatesJson = "";
    private String promotionalNameVariable = "VAR1";
    private String promotionalOfferCodeVariable = "VAR2";
    private long dispatchDelayMs = 5000;
    private Environment environment;

    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }
    public String getMsg91AuthKey() { return msg91AuthKey; }
    public void setMsg91AuthKey(String msg91AuthKey) { this.msg91AuthKey = msg91AuthKey; }
    public String getMsg91FlowUrl() { return msg91FlowUrl; }
    public void setMsg91FlowUrl(String msg91FlowUrl) { this.msg91FlowUrl = msg91FlowUrl; }
    public String getMsg91WidgetId() { return msg91WidgetId; }
    public void setMsg91WidgetId(String msg91WidgetId) { this.msg91WidgetId = msg91WidgetId; }
    public String getMsg91WidgetAuthToken() { return msg91WidgetAuthToken; }
    public void setMsg91WidgetAuthToken(String msg91WidgetAuthToken) { this.msg91WidgetAuthToken = msg91WidgetAuthToken; }
    public String getPromotionalTemplateId() {
        String configured = valueOrEnvironment(promotionalTemplateId, "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATE_ID",
                "dreamspex.sms.promotional-template-id");
        if (configured != null && !configured.isBlank()) return configured;
        String legacy = environment == null ? null : environment.getProperty("DREAMSPEX_SMS_MSG91_TEMPLATE_ID");
        return legacy == null || legacy.isBlank() ? configured : legacy.trim();
    }
    public void setPromotionalTemplateId(String promotionalTemplateId) { this.promotionalTemplateId = promotionalTemplateId; }
    public String getPromotionalTemplateBody() {
        return valueOrEnvironmentPreservingWhitespace(promotionalTemplateBody,
                "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATE_BODY", "dreamspex.sms.promotional-template-body");
    }
    public void setPromotionalTemplateBody(String promotionalTemplateBody) { this.promotionalTemplateBody = promotionalTemplateBody; }
    public String getPromotionalTemplatesJson() { return promotionalTemplatesJson; }
    public void setPromotionalTemplatesJson(String promotionalTemplatesJson) {
        this.promotionalTemplatesJson = promotionalTemplatesJson;
    }
    public List<PromotionalTemplateConfig> configuredPromotionalTemplates() {
        String configuredJson = valueOrEnvironmentPreservingWhitespace(promotionalTemplatesJson,
                "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATES", "dreamspex.sms.promotional-templates-json");
        if (configuredJson != null && !configuredJson.isBlank()) {
            try {
                List<PromotionalTemplateConfig> values = OBJECT_MAPPER.readValue(configuredJson,
                        new TypeReference<List<PromotionalTemplateConfig>>() {});
                if (values == null) throw new IllegalStateException(
                        "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATES must be a JSON array of template ID/body pairs.");
                return values;
            } catch (JsonProcessingException exception) {
                throw new IllegalStateException(
                        "DREAMSPEX_SMS_PROMOTIONAL_TEMPLATES must be a JSON array of template ID/body pairs.",
                        exception);
            }
        }
        PromotionalTemplateConfig legacy = new PromotionalTemplateConfig();
        legacy.setId(getPromotionalTemplateId());
        legacy.setBody(getPromotionalTemplateBody());
        return List.of(legacy);
    }
    public String getPromotionalNameVariable() {
        return valueOrEnvironment(promotionalNameVariable, "DREAMSPEX_SMS_PROMOTIONAL_NAME_VARIABLE",
                "dreamspex.sms.promotional-name-variable");
    }
    public void setPromotionalNameVariable(String promotionalNameVariable) { this.promotionalNameVariable = promotionalNameVariable; }
    public String getPromotionalOfferCodeVariable() {
        return valueOrEnvironment(promotionalOfferCodeVariable, "DREAMSPEX_SMS_PROMOTIONAL_OFFER_CODE_VARIABLE",
                "dreamspex.sms.promotional-offer-code-variable");
    }
    public void setPromotionalOfferCodeVariable(String promotionalOfferCodeVariable) { this.promotionalOfferCodeVariable = promotionalOfferCodeVariable; }
    public long getDispatchDelayMs() { return dispatchDelayMs; }
    public void setDispatchDelayMs(long dispatchDelayMs) { this.dispatchDelayMs = dispatchDelayMs; }

    @Override
    public void setEnvironment(Environment environment) {
        this.environment = environment;
    }

    public String templateId(String notificationType) {
        if (environment == null) return null;
        String configured = environment.getProperty("DREAMSPEX_SMS_TEMPLATES_" + notificationType);
        if (configured == null || configured.isBlank()) {
            String propertyName = "dreamspex.sms.templates."
                    + notificationType.toLowerCase(java.util.Locale.ROOT).replace('_', '-');
            configured = environment.getProperty(propertyName);
        }
        return configured == null || configured.isBlank() ? null : configured.trim();
    }

    private String valueOrEnvironment(String value, String environmentName, String propertyName) {
        String configured = environment == null ? null : environment.getProperty(environmentName);
        if (configured == null || configured.isBlank()) configured = environment == null ? null : environment.getProperty(propertyName);
        return configured == null || configured.isBlank() ? value : configured.trim();
    }

    private String valueOrEnvironmentPreservingWhitespace(String value, String environmentName, String propertyName) {
        String configured = environment == null ? null : environment.getProperty(environmentName);
        if (configured == null || configured.isBlank()) {
            configured = environment == null ? null : environment.getProperty(propertyName);
        }
        return configured == null ? value : configured;
    }

    public static class PromotionalTemplateConfig {
        private String id = "";
        private String body = "";

        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getBody() { return body; }
        public void setBody(String body) { this.body = body; }
    }
}
