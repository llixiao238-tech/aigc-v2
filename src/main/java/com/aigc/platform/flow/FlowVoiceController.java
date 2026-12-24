package com.aigc.platform.flow;

import com.aigc.platform.account.RoleGuard;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.workshop.ProjectAccessGuard;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Flow 语音画布控制器（快轨零落库，不写 Agent 会话表；支持逐工具 SSE 流式下发）
 */
@RestController
@RequestMapping("/api/flow")
@RequiredArgsConstructor
public class FlowVoiceController {

    private final FlowFastRouterService routerService;
    private final FlowRouterEngine routerEngine;
    private final FlowAsrProxyHandler asrProxyHandler;
    private final FlowTraceLogger traceLogger;
    private final ProjectAccessGuard accessGuard;
    private final FileController fileController;
    private final RoleGuard roleGuard;

    @GetMapping("/config")
    public Map<String, Object> getConfig() {
        boolean ds = routerService.isDashscopeConfigured();
        boolean tk = routerService.isTokengineConfigured();
        if (ds) {
            asrProxyHandler.prewarmStandbyAsync();
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("engineId", routerEngine.getEngineId());
        out.put("supportsNativeAudio", routerEngine.supportsNativeAudio());
        out.put("asrConfigured", ds);
        out.put("dashscopeConfigured", ds);
        out.put("tokengineConfigured", tk);
        out.put("defaultProvider", ds ? "dashscope" : (tk ? "tokengine" : "none"));
        out.put("defaultModel", ds ? routerService.getDefaultFastModel() : "qwen/qwen3.8-flash");
        out.put("tools", FlowToolSchemas.manifest());
        return out;
    }

    @PostMapping("/trace")
    public Map<String, Object> recordTrace(@RequestBody TraceBatchRequest req) {
        int accepted = traceLogger.logFrontendBatch(
                req != null ? req.getSessionId() : null,
                UserContext.get(),
                req != null ? req.getEvents() : null
        );
        return Map.of("ok", true, "accepted", accepted);
    }

    @GetMapping("/trace/recent")
    public Map<String, Object> recentTrace(@RequestParam(defaultValue = "100") int limit,
                                           HttpServletRequest request) {
        boolean isStaff = false;
        try {
            roleGuard.requireStaff(request);
            isStaff = true;
        } catch (BusinessException ignored) {
            // 普通用户仅允许查看自己的轨迹事件，禁止读取其他用户的语音转写
        }
        Long currentUid = UserContext.get();
        List<Map<String, Object>> raw = traceLogger.readRecent(isStaff ? limit : Math.min(limit * 3, 300));
        List<Map<String, Object>> events;
        if (isStaff) {
            events = raw;
        } else {
            String uidStr = currentUid == null ? "" : String.valueOf(currentUid);
            events = raw.stream()
                    .filter(ev -> uidStr.equals(String.valueOf(ev.get("uid"))))
                    .limit(Math.max(1, Math.min(limit, 300)))
                    .toList();
        }
        return Map.of(
                "file", FlowTraceLogger.TRACE_FILE_DISPLAY,
                "count", events.size(),
                "events", events
        );
    }

    @GetMapping("/tools")
    public Map<String, Object> listTools() {
        return Map.of("tools", FlowToolSchemas.manifest());
    }

    @PostMapping("/warmup")
    public Map<String, Object> warmup() {
        asrProxyHandler.prewarmStandbyAsync();
        return routerEngine.warmup();
    }

    @PostMapping("/projects/{projectId}/route")
    public FlowFastRouterService.FlowRouteResponse route(
            @PathVariable Long projectId,
            @RequestBody FlowFastRouterService.FlowRouteRequest req
    ) {
        accessGuard.checkProject(projectId);
        return routerEngine.route(projectId, req);
    }

    /**
     * 逐工具 SSE 流式快轨：大模型每吐完一个完整工具 JSON 立即推送 tool_call 事件，
     * 客户端在说话刚结束或投机预推阶段即可边想边落画布，并支持中断取消上游 HTTP 流。
     */
    @PostMapping(value = "/projects/{projectId}/route/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter routeStream(
            @PathVariable Long projectId,
            @RequestBody FlowFastRouterService.FlowRouteRequest req,
            HttpServletResponse response
    ) {
        accessGuard.checkProject(projectId);
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache");
        SseEmitter emitter = new SseEmitter(30_000L);
        routerEngine.routeStream(projectId, req, emitter);
        return emitter;
    }

    @PostMapping("/projects/{projectId}/deep-think")
    public Map<String, Object> deepThink(
            @PathVariable Long projectId,
            @RequestBody FlowFastRouterService.DeepThinkRequest req
    ) {
        accessGuard.checkProject(projectId);
        return routerService.deepThink(projectId, req);
    }

    @PostMapping("/projects/{projectId}/analyze-image")
    public Map<String, Object> analyzeImage(
            @PathVariable Long projectId,
            @RequestBody AnalyzeImageRequest req
    ) {
        accessGuard.checkProject(projectId);
        String fileRef = req != null ? req.getFileRef() : null;
        if (fileRef == null || fileRef.isBlank()) {
            throw new BusinessException("INVALID", "缺少图片引用 fileRef");
        }
        if (!fileController.canAccess(fileRef, UserContext.get())) {
            throw new BusinessException("FORBIDDEN", "无权访问该图片文件");
        }
        String answer = routerService.analyzeStandaloneImage(fileRef, req.getQuestion());
        return Map.of("answer", answer);
    }

    @Data
    public static class AnalyzeImageRequest {
        private String fileRef;
        private String question;
    }

    @Data
    public static class TraceBatchRequest {
        private String sessionId;
        private List<Map<String, Object>> events;
    }
}
