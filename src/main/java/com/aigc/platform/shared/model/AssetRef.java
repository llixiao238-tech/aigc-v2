package com.aigc.platform.shared.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 参考素材引用
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AssetRef {

    /** 素材文件逻辑路径 */
    private String fileRef;

    /** 素材类型（image/video） */
    private String contentType;

    /** 素材标签 */
    private java.util.List<String> tags;
}
