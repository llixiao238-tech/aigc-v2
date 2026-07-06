package com.aigc.platform.shared.storage;

import java.io.InputStream;

/**
 * 资产存储抽象接口
 * 默认实现 LocalFileStorage，后续可替换为 OssStorage
 */
public interface AssetStorage {

    /**
     * 存储文件
     *
     * @param data        文件输入流
     * @param contentType MIME 类型
     * @param scope       存储范围（project / library）
     * @param ownerKey    归属标识（如 projectId / "library"）
     * @return 文件逻辑路径 fileRef（如 "project/123/asset/uuid.png"）
     */
    String put(InputStream data, String contentType, String scope, String ownerKey);

    /**
     * 读取文件
     *
     * @param fileRef 文件逻辑路径
     * @return 文件输入流
     */
    InputStream get(String fileRef);

    /**
     * 删除文件
     *
     * @param fileRef 文件逻辑路径
     */
    void delete(String fileRef);

    /**
     * 获取预览 URL（本地直链 / 后续 OSS 预签名）
     *
     * @param fileRef 文件逻辑路径
     * @return 可访问的 URL
     */
    String previewUrl(String fileRef);

    /**
     * 判断文件是否存在
     *
     * @param fileRef 文件逻辑路径
     * @return 是否存在
     */
    boolean exists(String fileRef);
}
