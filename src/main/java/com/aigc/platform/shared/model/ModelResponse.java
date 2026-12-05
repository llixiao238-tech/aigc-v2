package com.aigc.platform.shared.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 模型调用响应
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ModelResponse {

    /** TEXT：文本/JSON；IMAGE/VIDEO：文件引用 */
    private String content;

    /** Token 消耗数量 */
    private int tokenCount;

    /** 是否为估算的 Token（供应商未返回时按规则估算） */
    private boolean estimated;

    /** 供应商侧任务号，便于排障 */
    private String providerTaskId;

    /** LLM 输出是否因 max_tokens 限制被截断（finish_reason=length） */
    @Builder.Default
    private boolean truncated = false;
}
