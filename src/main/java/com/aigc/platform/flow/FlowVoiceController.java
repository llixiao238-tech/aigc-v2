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
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Flow 语音画布控制器（单一主脑快轨零落库，不写 Agent 会话表；逐工具 SSE 流式下发）
 */
@RestController
@RequestMapping("/api/flow")
@RequiredArgsConstructor
public class FlowVoiceController {

    private final FlowFastRouterService routerService;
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
        out.put("engineId", routerService.getEngineId());
        out.put("supportsNativeAudio", routerService.supportsNativeAudio());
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

    @GetMapping("/skills/read")
    public Map<String, Object> readFlowSkills(@RequestParam("ids") String idsCsv) {
        List<String> ids = idsCsv == null ? List.of() : List.of(idsCsv.split(","));
        return routerService.readSkillsForInspect(ids);
    }

    @GetMapping("/debug/topology")
    public Map<String, Object> getDebugTopology() {
        return routerService.getDebugTopology();
    }

    @GetMapping("/debug/docs")
    public Map<String, Object> getDebugDocs() {
        return routerService.getDebugEditableDocs();
    }

    @PutMapping("/debug/docs")
    public Map<String, Object> saveDebugDoc(@RequestBody Map<String, String> body) {
        try {
            return routerService.saveDebugEditableDoc(
                    body != null ? body.get("kind") : null,
                    body != null ? body.get("id") : null,
                    body != null ? body.get("content") : null
            );
        } catch (IllegalArgumentException e) {
            throw new BusinessException("INVALID_DEBUG_DOC", e.getMessage());
        } catch (IllegalStateException e) {
            throw new BusinessException("DEBUG_DOC_READONLY", e.getMessage());
        }
    }

    @GetMapping("/debug/snapshots")
    public Map<String, Object> getDebugSnapshots(
            @RequestParam(defaultValue = "30") int limit,
            HttpServletRequest request
    ) {
        boolean isStaff = false;
        try {
            roleGuard.requireStaff(request);
            isStaff = true;
        } catch (BusinessException ignored) {
        }
        List<Map<String, Object>> snapshots = routerService.getDebugSnapshots(UserContext.get(), isStaff, limit);
        return Map.of("count", snapshots.size(), "snapshots", snapshots);
    }

    @DeleteMapping("/debug/snapshots")
    public Map<String, Object> clearDebugSnapshots(HttpServletRequest request) {
        boolean isStaff = false;
        try {
            roleGuard.requireStaff(request);
            isStaff = true;
        } catch (BusinessException ignored) {
        }
        int cleared = routerService.clearDebugSnapshots(UserContext.get(), isStaff);
        return Map.of("ok", true, "cleared", cleared);
    }

    @PostMapping("/warmup")
    public Map<String, Object> warmup() {
        asrProxyHandler.prewarmStandbyAsync();
        return routerService.warmup();
    }

    /**
     * 逐工具 SSE 流式快轨：大模型每吐完一个完整工具 JSON 立即推送 tool_call 事件，
     * 并支持中断取消上游 HTTP 流。项目权限与参数校验异常统一在 SSE 流内推送 event:error，
     * 彻底消灭 Accept:text/event-stream 下的 HTTP 500 空体。
     */
    @PostMapping(value = "/projects/{projectId}/route/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter routeStream(
            @PathVariable Long projectId,
            @RequestBody(required = false) FlowFastRouterService.FlowRouteRequest req,
            HttpServletResponse response
    ) {
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache");
        SseEmitter emitter = new SseEmitter(90_000L);
        Long userId;
        try {
            if (projectId == null || projectId <= 0) {
                throw new BusinessException("INVALID", "无效的项目 ID");
            }
            if (req == null) {
                throw new BusinessException("INVALID", "请求体不能为空");
            }
            accessGuard.checkProject(projectId);
            userId = accessGuard.requireUserId();
        } catch (BusinessException ex) {
            return completeWithSseError(emitter, ex.getCode(), ex.getMessage());
        }
        routerService.routeStream(projectId, userId, req, emitter);
        return emitter;
    }

    private SseEmitter completeWithSseError(SseEmitter emitter, String code, String message) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("code", (code != null && !code.isBlank()) ? code : "ERROR");
        payload.put("message", (message != null && !message.isBlank()) ? message : "请求校验失败");
        try {
            emitter.send(SseEmitter.event().name("error").data(payload));
        } catch (IOException ignored) {
        } finally {
            emitter.complete();
        }
        return emitter;
    }

    /**
     * 会话记忆摘要压缩（Compaction）：将早期对话浓缩为固定 4 槽位创作决策备忘录。
     */
    @PostMapping("/projects/{projectId}/compact-memory")
    public Map<String, Object> compactMemory(
            @PathVariable Long projectId,
            @RequestBody FlowFastRouterService.CompactMemoryRequest req
    ) {
        accessGuard.checkProject(projectId);
        return routerService.compactMemory(projectId, req);
    }

    /**
     * 按需视觉识图：缺失文件、坏图或 VLM 识别失败时显式返回 HTTP 422 + {ok:false, error}，
     * 杜绝返回假 OK 导致模型凭空脑补画面光影。
     */
    @PostMapping("/projects/{projectId}/analyze-image")
    public ResponseEntity<Map<String, Object>> analyzeImage(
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
        FlowFastRouterService.ImageAnalysisResult result =
                routerService.analyzeStandaloneImageResult(fileRef, req.getQuestion());
        if (!result.ok()) {
            Map<String, Object> err = new LinkedHashMap<>();
            err.put("ok", false);
            err.put("error", result.error());
            err.put("message", result.error());
            return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(err);
        }
        return ResponseEntity.ok(Map.of("ok", true, "answer", result.answer()));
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
