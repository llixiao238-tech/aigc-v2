package com.aigc.platform.shared.storage;

import org.springframework.core.io.Resource;

import java.io.IOException;
import java.io.InputStream;
import java.util.Optional;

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
     * @param scope       存储范围（project / library / personal）
     * @param ownerKey    归属标识（如 projectId / "library" / userId）
     * @return 文件逻辑路径 fileRef（如 "project/123/asset/uuid.png"）
     */
    String put(InputStream data, String contentType, String scope, String ownerKey);

    /**
     * 将已有本地逻辑文件零拷贝硬链接（不支持硬链接时回退为文件复制）到目标存储范围。
     * 用于个人资产库 Copy-on-Archive 及技能参考图绑定（personal/{userId}/...）。
     *
     * @param srcFileRef  源文件逻辑路径
     * @param dstScope    目标存储范围（如 "personal"）
     * @param dstOwnerKey 目标归属路径（如 String.valueOf(userId) 或 userId + "/skills"）
     * @return 新生成的目标逻辑路径 fileRef
     * @throws IOException 源文件不存在、路径越界或写入失败
     */
    String linkOrCopy(String srcFileRef, String dstScope, String dstOwnerKey) throws IOException;

    /**
     * 读取文件
     *
     * @param fileRef 文件逻辑路径
     * @return 文件输入流
     */
    InputStream get(String fileRef);

    /**
     * 获取可随机访问的 Spring Resource（支持 Content-Length / ETag / HTTP Byte-Range 206）。
     * 默认返回 empty，调用方可安全回退到 {@link #get(String)}。
     *
     * @param fileRef 文件逻辑路径
     * @return Resource（若实现支持且文件存在）
     */
    default Optional<Resource> getResource(String fileRef) {
        return Optional.empty();
    }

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
