package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 剧本控制器
 */
@RestController
@RequiredArgsConstructor
public class ScriptController {

    private final ScriptService scriptService;

    /**
     * 查询项目剧本列表
     */
    @GetMapping("/api/workshop/projects/{pid}/scripts")
    public List<Script> getScripts(
            @PathVariable Long pid,
            @RequestParam(required = false) Script.Scope scope) {
        return scriptService.getScripts(pid, scope);
    }

    /**
     * 获取剧本详情
     */
    @GetMapping("/api/workshop/scripts/{id}")
    public Script getScript(@PathVariable Long id) {
        return scriptService.getScript(id);
    }

    /**
     * 手动创建剧本
     */
    @PostMapping("/api/workshop/projects/{pid}/scripts/manual")
    public Script createManualScript(@PathVariable Long pid, @RequestBody CreateScriptRequest request) {
        return scriptService.createManualScript(pid, request.getContent(), request.getScope(), request.getEpisodeId());
    }

    /**
     * AI 剧本化
     */
    @PostMapping("/api/workshop/projects/{pid}/scripts/ai-scriptize")
    public GenerationJob triggerAiScriptize(@PathVariable Long pid, @RequestBody AiScriptizeRequest request) {
        return scriptService.triggerAiScriptize(pid, request.getPrompt());
    }

    /**
     * AI 续写
     */
    @PostMapping("/api/workshop/scripts/{id}/ai-continue")
    public GenerationJob triggerAiContinue(@PathVariable Long id, @RequestBody AiContinueRequest request) {
        return scriptService.triggerAiContinue(id, request.getPrompt());
    }

    /**
     * 编辑剧本
     */
    @PutMapping("/api/workshop/scripts/{id}")
    public Script updateScript(@PathVariable Long id, @RequestBody UpdateScriptRequest request) {
        return scriptService.updateScript(id, request.getContent());
    }

    /**
     * 删除剧本
     */
    @DeleteMapping("/api/workshop/scripts/{id}")
    public ResponseEntity<Void> deleteScript(@PathVariable Long id) {
        scriptService.deleteScript(id);
        return ResponseEntity.noContent().build();
    }

    // --- DTO ---

    public static class CreateScriptRequest {
        private String content;
        private Script.Scope scope;
        private Long episodeId;
        public String getContent() { return content; }
        public void setContent(String content) { this.content = content; }
        public Script.Scope getScope() { return scope; }
        public void setScope(Script.Scope scope) { this.scope = scope; }
        public Long getEpisodeId() { return episodeId; }
        public void setEpisodeId(Long episodeId) { this.episodeId = episodeId; }
    }

    public static class AiScriptizeRequest {
        private String prompt;
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
    }

    public static class AiContinueRequest {
        private String prompt;
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
    }

    public static class UpdateScriptRequest {
        private String content;
        public String getContent() { return content; }
        public void setContent(String content) { this.content = content; }
    }
}
