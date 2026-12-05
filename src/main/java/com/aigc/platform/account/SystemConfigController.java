package com.aigc.platform.account;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 平台默认 API 配置（仅平台管理员）
 *
 * GET  /api/admin/system-config                    全部槽位（Key 掩码）
 * PUT  /api/admin/system-config/{slot}             保存某槽位（apiKey 留空 = 不修改）
 * POST /api/admin/system-config/{slot}/test        测试连通性（可带草稿值）
 * GET  /api/admin/system-config/history            变更记录
 */
@RestController
@RequestMapping("/api/admin/system-config")
@RequiredArgsConstructor
public class SystemConfigController {

    private final SystemApiConfigService service;
    private final RoleGuard roleGuard;

    /** 保存请求体 */
    public record UpdateRequest(String baseUrl, String modelId, String apiKey) {
    }

    /** 测试请求体（各字段为空时用已保存的值） */
    public record TestRequest(String baseUrl, String modelId, String apiKey) {
    }

    @GetMapping
    public List<SystemApiConfigService.SlotView> list(HttpServletRequest request) {
        roleGuard.requireAdmin(request);
        return service.listAll();
    }

    @PutMapping("/{slot}")
    public SystemApiConfigService.SlotView update(@PathVariable String slot,
                                                 @RequestBody UpdateRequest body,
                                                 HttpServletRequest request) {
        UserAccount operator = roleGuard.requireAdmin(request);
        return service.update(slot,
                new SystemApiConfigService.UpdateCommand(body.baseUrl(), body.modelId(), body.apiKey()),
                operator.getUsername());
    }

    @PostMapping("/{slot}/test")
    public ConnectivityProbe.Result test(@PathVariable String slot,
                                        @RequestBody(required = false) TestRequest body,
                                        HttpServletRequest request) {
        roleGuard.requireAdmin(request);
        String baseUrl = body == null ? null : body.baseUrl();
        String modelId = body == null ? null : body.modelId();
        String apiKey = body == null ? null : body.apiKey();
        return service.test(slot, baseUrl, modelId, apiKey);
    }

    @GetMapping("/history")
    public List<SystemApiConfigService.LogView> history(
            @RequestParam(required = false) String slot,
            @RequestParam(defaultValue = "50") int limit,
            HttpServletRequest request) {
        roleGuard.requireAdmin(request);
        return service.history(slot, limit);
    }
}
