package com.aigc.platform.shared.common;

import org.junit.jupiter.api.Test;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SignedMediaUrlServiceTest {

    @Test
    void signAndVerifyHttpsUrl() {
        SignedMediaUrlService svc = new SignedMediaUrlService(
                "https://app.example.com/", "test-secret", "fallback", 600
        );
        assertTrue(svc.isConfigured());

        String url = svc.buildPublicImageUrl("workspace/12/abc-123.png");
        assertNotNull(url);
        assertTrue(url.startsWith("https://app.example.com/api/public/media?"));

        Map<String, String> q = parseQuery(url);
        String ref = URLDecoder.decode(q.get("ref"), StandardCharsets.UTF_8);
        long exp = Long.parseLong(q.get("exp"));
        String sig = q.get("sig");

        assertEquals("workspace/12/abc-123.png", ref);
        assertTrue(exp > Instant.now().getEpochSecond());
        assertTrue(svc.verify(ref, exp, sig));
        assertFalse(svc.verify("workspace/12/other.png", exp, sig));
        assertFalse(svc.verify(ref, exp + 1, sig));
        assertFalse(svc.verify(ref, exp, sig + "x"));
        assertFalse(svc.verify(ref, Instant.now().getEpochSecond() - 5, sig));
    }

    @Test
    void rejectsNonHttpsBaseUrlAndUnsafeRefs() {
        SignedMediaUrlService unconfigured = new SignedMediaUrlService("", "s", "f", 600);
        assertFalse(unconfigured.isConfigured());
        assertNull(unconfigured.buildPublicImageUrl("workspace/1/a.png"));

        SignedMediaUrlService httpOnly = new SignedMediaUrlService("http://8.148.241.252", "s", "f", 600);
        assertFalse(httpOnly.isConfigured());
        assertNull(httpOnly.buildPublicImageUrl("workspace/1/a.png"));

        SignedMediaUrlService ok = new SignedMediaUrlService("https://app.example.com", "s", "f", 600);
        assertNull(ok.buildPublicImageUrl("../secret.png"));
        assertNull(ok.buildPublicImageUrl("/abs/a.png"));
        assertNull(ok.buildPublicImageUrl("workspace/1/video.mp4"));
        assertNull(ok.buildPublicImageUrl("workspace/1/data.json"));
    }

    private static Map<String, String> parseQuery(String url) {
        String query = url.substring(url.indexOf('?') + 1);
        Map<String, String> map = new HashMap<>();
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            map.put(pair.substring(0, idx), pair.substring(idx + 1));
        }
        return map;
    }
}
