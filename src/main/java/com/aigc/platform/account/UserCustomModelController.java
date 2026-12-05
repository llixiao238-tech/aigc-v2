package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 用户自定义模型 + 平台预置模型目录
 *
 * GET    /api/account/custom-models                平台目录 + 我的自定义模型 + 协议选项
 * POST   /api/account/custom-models                添加自定义模型
 * PUT    /api/account/custom-models/{id}           更新（apiKey 为空时沿用旧 Key）
 * DELETE /api/account/custom-models/{id}           删除
 * POST   /api/account/custom-models/{id}/test      测试自定义模型连通性
 * POST   /api/account/custom-models/platform-test  测试平台预置模型连通性
 */
@RestController
@RequestMapping("/api/account/custom-models")
@RequiredArgsConstructor
public class UserCustomModelController {

    private final UserCustomModelService service;

    /** 平台预置模型测试请求体 */
    public record PlatformTestRequest(String model) {
    }

    /** 表单内测试请求体（配置未保存；apiKey 为空且带 id 时沿用该记录已保存 Key） */
    public record DraftTestRequest(Long id, String modelId, String protocol, String baseUrl,
                                   Boolean fullUrl, String apiKey) {
    }

    @GetMapping
    public Map<String, Object> list() {
        Long userId = requireUser();
        return Map.of(
                "platform", service.platformCatalog(),
                "custom", service.list(userId),
                "protocols", service.protocolOptions());
    }

    @PostMapping
    public UserCustomModelService.CustomModelView create(@RequestBody UserCustomModelService.UpsertCommand cmd) {
        return service.create(requireUser(), cmd);
    }

    @PutMapping("/{id}")
    public UserCustomModelService.CustomModelView update(@PathVariable Long id,
                                                        @RequestBody UserCustomModelService.UpsertCommand cmd) {
        return service.update(requireUser(), id, cmd);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Long id) {
        service.delete(requireUser(), id);
        return Map.of("deleted", true);
    }

    @PostMapping("/{id}/test")
    public UserCustomModelService.TestResult test(@PathVariable Long id) {
        return service.test(requireUser(), id);
    }

    @PostMapping("/platform-test")
    public UserCustomModelService.TestResult testPlatform(@RequestBody PlatformTestRequest request) {
        requireUser();
        if (request.model() == null || request.model().isBlank()) {
            throw new BusinessException("EMPTY_MODEL", "请指定要测试的模型");
        }
        return service.testPlatform(request.model());
    }

    @PostMapping("/draft-test")
    public UserCustomModelService.TestResult testDraft(@RequestBody DraftTestRequest request) {
        return service.testDraft(requireUser(), request.id(), request.modelId(), request.protocol(),
                request.baseUrl(), request.fullUrl(), request.apiKey());
    }

    private Long requireUser() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userId;
    }
}