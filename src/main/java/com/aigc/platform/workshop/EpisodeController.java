package com.aigc.platform.workshop;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 分集控制器
 */
@RestController
@RequiredArgsConstructor
public class EpisodeController {

    private final EpisodeService episodeService;

    /**
     * 查询项目分集列表
     */
    @GetMapping("/api/workshop/projects/{pid}/episodes")
    public List<Episode> getEpisodes(@PathVariable Long pid) {
        return episodeService.getEpisodes(pid);
    }

    /**
     * 创建分集
     */
    @PostMapping("/api/workshop/projects/{pid}/episodes")
    public Episode createEpisode(@PathVariable Long pid, @RequestBody CreateEpisodeRequest request) {
        return episodeService.createEpisode(pid, request.getName(), request.getScriptId());
    }

    /**
     * 编辑分集
     */
    @PutMapping("/api/workshop/episodes/{id}")
    public Episode updateEpisode(@PathVariable Long id, @RequestBody UpdateEpisodeRequest request) {
        return episodeService.updateEpisode(id, request.getName(), request.getStatus());
    }

    /**
     * 删除分集（级联删除分镜）
     */
    @DeleteMapping("/api/workshop/episodes/{id}")
    public ResponseEntity<Void> deleteEpisode(@PathVariable Long id) {
        episodeService.deleteEpisode(id);
        return ResponseEntity.noContent().build();
    }

    // --- DTO ---

    public static class CreateEpisodeRequest {
        private String name;
        private Long scriptId;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public Long getScriptId() { return scriptId; }
        public void setScriptId(Long scriptId) { this.scriptId = scriptId; }
    }

    public static class UpdateEpisodeRequest {
        private String name;
        private Episode.Status status;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public Episode.Status getStatus() { return status; }
        public void setStatus(Episode.Status status) { this.status = status; }
    }
}
