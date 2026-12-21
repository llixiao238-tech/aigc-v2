package com.aigc.platform.flow;

import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.workshop.ProjectAccessGuard;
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
    private final FlowAsrProxyHandler asrProxyHandler;
    private final FlowTraceLogger traceLogger;
    private final ProjectAccessGuard accessGuard;

    @GetMapping("/config")
    public Map<String, Object> getConfig() {
        boolean ds = routerService.isDashscopeConfigured();
        boolean tk = routerService.isTokengineConfigured();
        if (ds) {
            asrProxyHandler.prewarmStandbyAsync();
        }
        Map<String, Object> out = new LinkedHashMap<>();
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
    public Map<String, Object> recentTrace(@RequestParam(defaultValue = "100") int limit) {
        List<Map<String, Object>> events = traceLogger.readRecent(limit);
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
        return routerService.warmup();
    }

    @PostMapping("/projects/{projectId}/route")
    public FlowFastRouterService.FlowRouteResponse route(
            @PathVariable Long projectId,
            @RequestBody FlowFastRouterService.FlowRouteRequest req
    ) {
        accessGuard.checkProject(projectId);
        return routerService.route(projectId, req);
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
        routerService.routeStream(projectId, req, emitter);
        return emitter;
    }

    @PostMapping("/projects/{projectId}/analyze-image")
    public Map<String, Object> analyzeImage(
            @PathVariable Long projectId,
            @RequestBody AnalyzeImageRequest req
    ) {
        accessGuard.checkProject(projectId);
        String answer = routerService.analyzeStandaloneImage(req.getFileRef(), req.getQuestion());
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
