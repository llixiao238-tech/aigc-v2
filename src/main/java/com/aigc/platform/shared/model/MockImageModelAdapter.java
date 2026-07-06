package com.aigc.platform.shared.model;

import org.springframework.stereotype.Component;

/**
 * Mock 图像模型适配器
 */
@Component
public class MockImageModelAdapter extends BaseMockModelAdapter {

    @Override
    public Modality getModality() {
        return Modality.IMAGE;
    }
}
