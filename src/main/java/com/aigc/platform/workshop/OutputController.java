package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.InputStream;
import java.util.List;

/**
 * 成品控制器
 */
@RestController
@RequiredArgsConstructor
public class OutputController {

    private final OutputService outputService;
    private final ProjectAccessGuard guard;
    private final SqliteBusyRetry sqliteBusyRetry;

    /**
     * 生成帧图
     */
    @PostMapping("/api/workshop/shots/{id}/generate-frame")
    public GenerationJob generateFrame(@PathVariable Long id, @RequestBody(required = false) GenerateRequest request) {
        guard.checkShot(id);
        // 提交高峰时 SQLite 写锁会瞬时冲突：重试整段提交（save 自身是短事务，重试安全）
        return sqliteBusyRetry.execute("submit.frame", () -> outputService.generateFrame(id, request));
    }

    /**
     * 局部重绘（编辑已有帧图）
     */
    @PostMapping("/api/workshop/outputs/{id}/edit-frame")
    public GenerationJob editFrame(@PathVariable Long id, @RequestBody(required = false) GenerateRequest request) {
        guard.checkOutput(id);
        return sqliteBusyRetry.execute("submit.edit-frame", () -> outputService.editFrame(id, request));
    }

    /**
     * 生成视频
     */
    @PostMapping("/api/workshop/shots/{id}/generate-video")
    public GenerationJob generateVideo(@PathVariable Long id, @RequestBody(required = false) GenerateRequest request) {
        guard.checkShot(id);
        // 62 人同时点提交时，写锁冲突属于正常现象而不是错误：整段重试即可
        return sqliteBusyRetry.execute("submit.video", () -> outputService.generateVideo(id, request));
    }

    /**
     * 画布生成帧图（Phase 4 PB4）：不绑分镜的生成入口，
     * 请求体可携带 shotId（目标节点所在已登记分镜组时），否则以 0 占位（游离产出）。
     */
    @PostMapping("/api/workshop/canvas/generate-frame")
    public GenerationJob canvasGenerateFrame(@RequestBody(required = false) GenerateRequest request) {
        Long shotId = resolveRequestShotId(request);
        if (shotId > 0) guard.checkShot(shotId);
        return sqliteBusyRetry.execute("submit.canvas-frame", () -> outputService.generateFrame(shotId, request));
    }

    /**
     * 画布生成视频（Phase 4 PB4）：同上，shotId 可选。
     */
    @PostMapping("/api/workshop/canvas/generate-video")
    public GenerationJob canvasGenerateVideo(@RequestBody(required = false) GenerateRequest request) {
        Long shotId = resolveRequestShotId(request);
        if (shotId > 0) guard.checkShot(shotId);
        return sqliteBusyRetry.execute("submit.canvas-video", () -> outputService.generateVideo(shotId, request));
    }

    /** 画布生成入口的 shotId 解析：缺省/非正数 → 0 占位 */
    private static Long resolveRequestShotId(GenerateRequest request) {
        Long shotId = request != null ? request.getShotId() : null;
        return shotId != null && shotId > 0 ? shotId : 0L;
    }

    /**
     * 按生成任务查询产出（Phase 4 画布：任务完成后取 outputId ↔ fileRef）
     */
    @GetMapping("/api/workshop/jobs/{id}/outputs")
    public List<Output> getJobOutputs(@PathVariable Long id) {
        guard.checkJob(id);
        return outputService.getOutputsByJob(id);
    }

    // --- DTO ---

    public static class GenerateRequest {
        /** 可选：目标节点所在已登记分镜组的 Shot.id（画布生成入口用；缺省 = 游离产出 shotId=0 占位） */
        private Long shotId;
        private String prompt;
        private String model;
        private String aspectRatio;
        private String resolution;
        private Integer duration;
        private Integer count;
        private String mode;
        /** 采样种子：同提示词 + 同参数 + 同种子可确定性复现；缺省由后端随机生成并记录 */
        private Long seed;
        private String mediaType;
        private List<Long> assetIds;
        private List<String> referenceFileRefs;
        public Long getShotId() { return shotId; }
        public void setShotId(Long shotId) { this.shotId = shotId; }
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
        public String getModel() { return model; }
        public void setModel(String model) { this.model = model; }
        public String getAspectRatio() { return aspectRatio; }
        public void setAspectRatio(String aspectRatio) { this.aspectRatio = aspectRatio; }
        public String getResolution() { return resolution; }
        public void setResolution(String resolution) { this.resolution = resolution; }
        public Integer getDuration() { return duration; }
        public void setDuration(Integer duration) { this.duration = duration; }
        public Integer getCount() { return count; }
        public void setCount(Integer count) { this.count = count; }
        public String getMode() { return mode; }
        public void setMode(String mode) { this.mode = mode; }
        public Long getSeed() { return seed; }
        public void setSeed(Long seed) { this.seed = seed; }
        public String getMediaType() { return mediaType; }
        public void setMediaType(String mediaType) { this.mediaType = mediaType; }
        public List<Long> getAssetIds() { return assetIds; }
        public void setAssetIds(List<Long> assetIds) { this.assetIds = assetIds; }
        public List<String> getReferenceFileRefs() { return referenceFileRefs; }
        public void setReferenceFileRefs(List<String> referenceFileRefs) { this.referenceFileRefs = referenceFileRefs; }
    }

    /**
     * 查询分镜成品列表（草稿列表）
     */
    @GetMapping("/api/workshop/shots/{id}/outputs")
    public List<Output> getOutputs(@PathVariable Long id) {
        guard.checkShot(id);
        return outputService.getOutputs(id);
    }

    /**
     * 查询分集全部成品（画布分镜组产出同步用）
     */
    @GetMapping("/api/workshop/episodes/{eid}/outputs")
    public List<Output> getEpisodeOutputs(@PathVariable Long eid) {
        guard.checkEpisode(eid);
        return outputService.getOutputsByEpisode(eid);
    }

    /**
     * 定稿
     */
    @PutMapping("/api/workshop/outputs/{id}/finalize")
    public Output finalizeOutput(@PathVariable Long id) {
        guard.checkOutput(id);
        return outputService.finalizeOutput(id);
    }

    /**
     * 取消定稿
     */
    @PutMapping("/api/workshop/outputs/{id}/unfinalize")
    public Output unfinalizeOutput(@PathVariable Long id) {
        guard.checkOutput(id);
        return outputService.unfinalizeOutput(id);
    }

    /**
     * 成品入库（保存到资产库）
     */
    @PostMapping("/api/workshop/outputs/{id}/save-to-library")
    public Asset saveToLibrary(@PathVariable Long id) {
        guard.checkOutput(id);
        return outputService.saveToLibrary(id);
    }

    /**
     * 删除成品
     */
    @DeleteMapping("/api/workshop/outputs/{id}")
    public ResponseEntity<Void> deleteOutput(@PathVariable Long id) {
        guard.checkOutput(id);
        outputService.deleteOutput(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * 下载成品
     */
    @GetMapping("/api/workshop/outputs/{id}/download")
    public ResponseEntity<InputStreamResource> downloadOutput(@PathVariable Long id) {
        guard.checkOutput(id);
        Output output = outputService.getOutput(id);
        InputStream stream = outputService.downloadOutput(id);
        String contentType = output.getType() == Output.Type.FRAME ? "image/png" : "video/mp4";
        String filename = "output-" + id + (output.getType() == Output.Type.FRAME ? ".png" : ".mp4");
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .body(new InputStreamResource(stream));
    }

    /**
     * 查看成品来源（生成该成品所用的提示词与参数）
     */
    @GetMapping("/api/workshop/outputs/{id}/source")
    public java.util.Map<String, Object> getOutputSource(@PathVariable Long id) {
        guard.checkOutput(id);
        return outputService.getOutputSource(id);
    }

    /**
     * 更新成品素材名称
     */
    @PutMapping("/api/workshop/outputs/{id}/name")
    public Output renameOutput(@PathVariable Long id, @RequestBody RenameRequest request) {
        guard.checkOutput(id);
        return outputService.renameOutput(id, request.getName());
    }

    public static class RenameRequest {
        private String name;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
    }
}
