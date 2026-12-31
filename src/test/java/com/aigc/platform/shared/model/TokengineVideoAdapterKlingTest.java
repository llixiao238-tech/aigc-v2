package com.aigc.platform.shared.model;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class TokengineVideoAdapterKlingTest {

    private final TokengineVideoAdapter adapter = new TokengineVideoAdapter(null, null);

    @Test
    void kling45FirstLastFrameUsesTopLevelFields() {
        ModelRequest req = ModelRequest.builder()
                .prompt("平滑过渡到尾帧")
                .params(Map.of(
                        "mode", "first-last-frame",
                        "resolution", "1080P",
                        "duration", 6,
                        "aspectRatio", "16:9"
                ))
                .references(List.of(
                        AssetRef.builder().fileRef("https://example.com/start.png").contentType("image/png").build(),
                        AssetRef.builder().fileRef("https://example.com/end.png").contentType("image/png").build()
                ))
                .build();

        Map<String, Object> body = adapter.buildBody(req, "kling/kling-video-4.5-preview", "平滑过渡到尾帧");

        assertEquals("kling/kling-video-4.5-preview", body.get("model"));
        assertEquals("平滑过渡到尾帧", body.get("prompt"));
        assertEquals("1080p", body.get("resolution"));
        assertEquals(6, body.get("seconds"));
        assertFalse(body.containsKey("aspect_ratio"));
        assertEquals("https://example.com/start.png", body.get("first_frame"));
        assertEquals("https://example.com/end.png", body.get("last_frame"));
        assertFalse(body.containsKey("settings"));
        assertFalse(body.containsKey("metadata"));
        assertFalse(body.containsKey("size"));
        assertFalse(body.containsKey("ratio"));
        assertFalse(body.containsKey("image"));
    }

    @Test
    void kling45TextToVideoIncludesAspectRatio() {
        ModelRequest req = ModelRequest.builder()
                .prompt("阳光下的小溪")
                .params(Map.of(
                        "mode", "first-frame",
                        "resolution", "480P",
                        "duration", 5,
                        "aspectRatio", "16:9"
                ))
                .references(List.of())
                .build();

        Map<String, Object> body = adapter.buildBody(req, "kling/kling-video-4.5-preview", "阳光下的小溪");

        assertEquals("16:9", body.get("aspect_ratio"));
        assertFalse(body.containsKey("first_frame"));
        assertFalse(body.containsKey("last_frame"));
    }

    @Test
    void kling45FirstFrameOmitsLastFrameAndMaps720pTo480p() {
        ModelRequest req = ModelRequest.builder()
                .prompt("推进镜头")
                .params(Map.of(
                        "mode", "first-frame",
                        "resolution", "720P",
                        "duration", 99,
                        "aspectRatio", "adaptive"
                ))
                .references(List.of(
                        AssetRef.builder().fileRef("https://example.com/start.png").contentType("image/png").build(),
                        AssetRef.builder().fileRef("https://example.com/end.png").contentType("image/png").build()
                ))
                .build();

        Map<String, Object> body = adapter.buildBody(req, "kling/kling-video-4.5-preview", "推进镜头");

        assertEquals("480p", body.get("resolution"));
        assertEquals(45, body.get("seconds"));
        assertEquals("https://example.com/start.png", body.get("first_frame"));
        assertFalse(body.containsKey("last_frame"));
        assertFalse(body.containsKey("aspect_ratio"));
    }

    @Test
    void kling45RejectsVideoReference() {
        ModelRequest req = ModelRequest.builder()
                .prompt("参考视频")
                .params(Map.of("mode", "first-last-frame", "resolution", "480P", "duration", 5))
                .references(List.of(
                        AssetRef.builder().fileRef("https://example.com/ref.mp4").contentType("video/mp4").build()
                ))
                .build();

        RuntimeException ex = assertThrows(RuntimeException.class,
                () -> adapter.buildBody(req, "kling/kling-video-4.5-preview", "参考视频"));
        assertTrue(ex.getMessage().contains("参考视频"));
    }
}
