package com.aigc.platform.shared.model;

import org.springframework.stereotype.Component;

/**
 * Mock 文本模型适配器
 */
@Component
public class MockTextModelAdapter extends BaseMockModelAdapter {

    @Override
    public Modality getModality() {
        return Modality.TEXT;
    }
}
