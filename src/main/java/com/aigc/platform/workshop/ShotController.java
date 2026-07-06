package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 分镜控制器
 */
@RestController
@RequiredArgsConstructor
public class ShotController {

    private final ShotService shotService;

    /**
     * 查询分集分镜列表
     */
    @GetMapping("/api/workshop/episodes/{eid}/shots")
    public List<Shot> getShots(@PathVariable Long eid) {
        return shotService.getShots(eid);
    }

    /**
     * AI 拆分分镜
     */
    @PostMapping("/api/workshop/episodes/{eid}/shots/ai-split")
    public GenerationJob aiSplitStoryboard(@PathVariable Long eid) {
        return shotService.aiSplitStoryboard(eid);
    }

    /**
     * 手动新增分镜
     */
    @PostMapping("/api/workshop/episodes/{eid}/shots")
    public Shot createShot(@PathVariable Long eid, @RequestBody CreateShotRequest request) {
        return shotService.createShot(eid, request.getDescription(), request.getPrompt());
    }

    /**
     * 编辑分镜
     */
    @PutMapping("/api/workshop/shots/{id}")
    public Shot updateShot(@PathVariable Long id, @RequestBody UpdateShotRequest request) {
        return shotService.updateShot(id, request.getDescription(), request.getPrompt());
    }

    /**
     * 删除分镜
     */
    @DeleteMapping("/api/workshop/shots/{id}")
    public ResponseEntity<Void> deleteShot(@PathVariable Long id) {
        shotService.deleteShot(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * 拖拽排序分镜
     */
    @PutMapping("/api/workshop/episodes/{eid}/shots/reorder")
    public ResponseEntity<Void> reorderShots(@PathVariable Long eid, @RequestBody ReorderShotsRequest request) {
        shotService.reorderShots(eid, request.getShotIds());
        return ResponseEntity.noContent().build();
    }

    // --- DTO ---

    public static class CreateShotRequest {
        private String description;
        private String prompt;
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
    }

    public static class UpdateShotRequest {
        private String description;
        private String prompt;
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
    }

    public static class ReorderShotsRequest {
        private List<Long> shotIds;
        public List<Long> getShotIds() { return shotIds; }
        public void setShotIds(List<Long> shotIds) { this.shotIds = shotIds; }
    }
}
