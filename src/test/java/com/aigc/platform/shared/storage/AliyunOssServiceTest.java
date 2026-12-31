package com.aigc.platform.shared.storage;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class AliyunOssServiceTest {

    @Test
    void configuredAndPresignsHttpsUrl() {
        AliyunOssService oss = new AliyunOssService(
                "https://oss-cn-shenzhen.aliyuncs.com/",
                "flowo1",
                "test-ak",
                "test-sk",
                "/temp-kling/",
                900
        );
        assertTrue(oss.isConfigured());
        String url = oss.presignGetUrl("temp-kling/20261230/abc.png", 1800000000L);
        assertTrue(url.startsWith("https://flowo1.oss-cn-shenzhen.aliyuncs.com/temp-kling/20261230/abc.png?"));
        assertTrue(url.contains("OSSAccessKeyId=test-ak"));
        assertTrue(url.contains("Expires=1800000000"));
        assertTrue(url.contains("Signature="));
    }

    @Test
    void unconfiguredWhenMissingFields() {
        AliyunOssService oss = new AliyunOssService("", "flowo1", "ak", "sk", "temp-kling", 900);
        assertFalse(oss.isConfigured());
    }
}
