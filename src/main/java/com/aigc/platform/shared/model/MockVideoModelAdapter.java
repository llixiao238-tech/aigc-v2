package com.aigc.platform.shared.model;

import org.springframework.stereotype.Component;

/**
 * Mock 视频模型适配器
 */
@Component
public class MockVideoModelAdapter extends BaseMockModelAdapter {

    @Override
    public Modality getModality() {
        return Modality.VIDEO;
    }
}
