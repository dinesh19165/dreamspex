package com.dreamspex.notification;

public class SmsProviderException extends RuntimeException {
    private final boolean retryable;
    private final Integer httpStatus;
    private final String providerResponse;

    public SmsProviderException(String message, boolean retryable) {
        this(message, retryable, null, null, null);
    }

    public SmsProviderException(String message, boolean retryable, Throwable cause) {
        this(message, retryable, null, null, cause);
    }

    public SmsProviderException(String message, boolean retryable, Integer httpStatus,
                                String providerResponse) {
        this(message, retryable, httpStatus, providerResponse, null);
    }

    private SmsProviderException(String message, boolean retryable, Integer httpStatus,
                                 String providerResponse, Throwable cause) {
        super(message, cause);
        this.retryable = retryable;
        this.httpStatus = httpStatus;
        this.providerResponse = providerResponse;
    }

    public boolean isRetryable() { return retryable; }
    public Integer getHttpStatus() { return httpStatus; }
    public String getProviderResponse() { return providerResponse; }
}
