package com.aigc.platform.shared.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 模型调用请求
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ModelRequest {

    /** 模态 */
    private Modality modality;

    /** 提示词 */
    private String prompt;

    /** 参考素材（图生视频、风格参考等） */
    private java.util.List<AssetRef> references;

    /** 额外参数（尺寸、时长、风格等） */
    private java.util.Map<String, Object> params;

    /** 消耗场景标签（直写 TokenRecord） */
    private String scene;

    /** 关联的 Job ID（用于 Token 记录回链） */
    private Long jobId;
}
