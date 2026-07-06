package com.aigc.platform.shared.model;

/**
 * 模型适配器接口
 * 按模态归一，内部封装供应商异步（submit→poll），对上层同步
 */
public interface ModelAdapter {

    /**
     * 执行模型调用（同步式）
     *
     * @param request 调用请求
     * @return 调用响应
     */
    ModelResponse invoke(ModelRequest request);

    /**
     * 获取此 adapter 支持的模态
     */
    Modality getModality();

    /**
     * 获取供应商标识
     */
    String getProviderKey();
}
