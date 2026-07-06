package com.aigc.platform.shared.model;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class MockModelAdapterTest {

    @Test
    void mockTextAdapter_shouldReturnTextResponse() {
        MockTextModelAdapter adapter = new MockTextModelAdapter();
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt("测试文本生成")
                .scene("PARSE_PROJECT")
                .build();

        ModelResponse response = adapter.invoke(request);

        assertNotNull(response);
        assertNotNull(response.getContent());
        assertTrue(response.getContent().contains("synopsis"));
        assertTrue(response.getTokenCount() > 0);
        assertTrue(response.isEstimated());
        assertEquals("mock", adapter.getProviderKey());
        assertEquals(Modality.TEXT, adapter.getModality());
    }

    @Test
    void mockImageAdapter_shouldReturnImageRef() {
        MockImageModelAdapter adapter = new MockImageModelAdapter();
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.IMAGE)
                .prompt("生成角色图片")
                .scene("GENERATE_ASSET")
                .build();

        ModelResponse response = adapter.invoke(request);

        assertNotNull(response);
        assertTrue(response.getContent().startsWith("mock://image/"));
        assertEquals(50, response.getTokenCount());
    }

    @Test
    void mockVideoAdapter_shouldReturnVideoRef() {
        MockVideoModelAdapter adapter = new MockVideoModelAdapter();
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.VIDEO)
                .prompt("生成视频")
                .scene("GENERATE_VIDEO")
                .build();

        ModelResponse response = adapter.invoke(request);

        assertNotNull(response);
        assertTrue(response.getContent().startsWith("mock://video/"));
        assertEquals(200, response.getTokenCount());
    }

    @Test
    void mockTextAdapter_storyboardScene_shouldReturnShots() {
        MockTextModelAdapter adapter = new MockTextModelAdapter();
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt("拆分分镜")
                .scene("SPLIT_STORYBOARD")
                .build();

        ModelResponse response = adapter.invoke(request);

        assertNotNull(response);
        assertTrue(response.getContent().contains("shots"));
        assertTrue(response.getContent().contains("matchedTags"));
    }
}
