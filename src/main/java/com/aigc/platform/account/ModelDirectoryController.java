package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Agent 模型清单（创作侧模型选择器数据源）
 *
 * GET /api/models → {platform: [平台预置], custom: [当前用户自定义]}
 */
@RestController
@RequestMapping("/api/models")
@RequiredArgsConstructor
public class ModelDirectoryController {

    private final UserCustomModelService service;

    @GetMapping
    public UserCustomModelService.DirectoryView directory() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return service.directory(userId);
    }
}