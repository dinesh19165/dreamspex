package com.dreamspex.notification;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import com.dreamspex.config.SecurityProperties;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Configuration
@EnableScheduling
public class SmsConfiguration {
    private static final Logger log = LoggerFactory.getLogger(SmsConfiguration.class);

    @Bean(name = "smsTaskScheduler")
    ThreadPoolTaskScheduler smsTaskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("customer-sms-");
        return scheduler;
    }

    @Bean(name = "promotionalSmsTaskScheduler")
    ThreadPoolTaskScheduler promotionalSmsTaskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("promotional-sms-");
        return scheduler;
    }

    @Bean
    SmsTemplateDataCipher smsTemplateDataCipher(SecurityProperties security) {
        String secret = firstConfigured(security.otpSecret(), security.deliveryLinkEncryptionSecret(),
                security.jwtSecret());
        return new SmsTemplateDataCipher(secret);
    }

    @Bean
    SmsGateway smsGateway(RestClient.Builder builder, SmsProperties properties, Environment environment) {
        boolean mockAllowed = java.util.Arrays.stream(environment.getActiveProfiles())
                .anyMatch(profile -> java.util.Set.of("local", "dev", "test")
                        .contains(profile.toLowerCase(java.util.Locale.ROOT)));
        String provider = properties.getProvider();
        if ("msg91".equalsIgnoreCase(provider)) {
            log.info("SMS gateway selected provider=MSG91");
            return new Msg91SmsGateway(builder.requestFactory(msg91RequestFactory()), properties);
        }
        if ("mock".equalsIgnoreCase(provider) && mockAllowed) {
            log.info("SMS gateway selected provider=MOCK activeProfiles={}",
                    String.join(",", environment.getActiveProfiles()));
            return new MockSmsGateway();
        }
        if ("mock".equalsIgnoreCase(provider)) {
            throw new IllegalStateException(
                    "DREAMSPEX_SMS_PROVIDER=mock is allowed only with local, dev, or test profiles.");
        }
        throw new IllegalStateException(
                "Set DREAMSPEX_SMS_PROVIDER=msg91, or set it to mock only with local, dev, or test profiles.");
    }

    @Bean
    Msg91OtpWidgetClient msg91OtpWidgetClient(RestClient.Builder builder, SmsProperties properties) {
        return new Msg91OtpWidgetClient(builder.clone().requestFactory(msg91RequestFactory()), properties);
    }

    private SimpleClientHttpRequestFactory msg91RequestFactory() {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(5));
        requestFactory.setReadTimeout(Duration.ofSeconds(10));
        return requestFactory;
    }

    private String firstConfigured(String... values) {
        return java.util.Arrays.stream(values).filter(value -> value != null && !value.isBlank())
                .findFirst().orElse(null);
    }
}
