package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.MediaStreamingHelper;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 分集控制器
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class EpisodeController {

    private final EpisodeService episodeService;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final ShotRepository shotRepository;
    private final ProjectRepository projectRepository;
    private final SettingRepository settingRepository;
    private final ScriptRepository scriptRepository;
    private final AssetStorage assetStorage;
    private final ObjectMapper objectMapper;
    private final ProjectAccessGuard guard;

    /**
     * 查询项目分集列表
     */
    @GetMapping("/api/workshop/projects/{pid}/episodes")
    public List<Episode> getEpisodes(@PathVariable Long pid) {
        guard.checkProject(pid);
        return episodeService.getEpisodes(pid);
    }

    /**
     * 项目 Home 聚合：项目信息 + 统计 + 剧本 + 主体（角色/场景/物品）+ 剧集列表
     */
    @GetMapping("/api/workshop/projects/{pid}/home")
    public Map<String, Object> getProjectHome(@PathVariable Long pid) {
        guard.checkProject(pid);
        Project project = projectRepository.findById(pid)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + pid));
        List<Episode> episodes = episodeService.getEpisodes(pid);
        List<Script> scripts = scriptRepository.findByProjectId(pid);
        scripts.sort(Comparator.comparing(Script::getCreatedAt,
                Comparator.nullsLast(Comparator.naturalOrder())).reversed());

        List<Setting> settings = settingRepository.findByProjectId(pid);
        Map<String, List<Setting>> subjects = new LinkedHashMap<>();
        subjects.put("role", new ArrayList<>());
        subjects.put("scene", new ArrayList<>());
        subjects.put("prop", new ArrayList<>());
        for (Setting setting : settings) {
            switch (setting.getCategory()) {
                case ROLE -> subjects.get("role").add(setting);
                case SCENE -> subjects.get("scene").add(setting);
                case PROP -> subjects.get("prop").add(setting);
                default -> {
                    // 故事梗概 / 艺术风格 / 其他不属于主体库
                }
            }
        }

        long shotCount = episodes.stream().mapToLong(e -> e.getShotCount() == null ? 0 : e.getShotCount()).sum();
        long finalCount = episodes.stream().mapToLong(e -> e.getFinalCount() == null ? 0 : e.getFinalCount()).sum();
        long pointsUsed = episodes.stream().mapToLong(e -> e.getPointsUsed() == null ? 0 : e.getPointsUsed()).sum();

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("episodeCount", episodes.size());
        stats.put("scriptCount", scripts.size());
        stats.put("subjectCount", subjects.get("role").size() + subjects.get("scene").size() + subjects.get("prop").size());
        stats.put("shotCount", shotCount);
        stats.put("finalCount", finalCount);
        stats.put("pointsUsed", pointsUsed);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("project", project);
        body.put("stats", stats);
        body.put("scripts", toScriptSummaries(scripts));
        body.put("subjects", subjects);
        body.put("episodes", episodes);
        return body;
    }

    /** 剧本摘要（列表只需预览，避免把整篇正文塞进 Home 响应） */
    private List<Map<String, Object>> toScriptSummaries(List<Script> scripts) {
        List<Map<String, Object>> result = new ArrayList<>();
        for (Script script : scripts) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", script.getId());
            item.put("scope", script.getScope());
            item.put("source", script.getSource());
            item.put("episodeId", script.getEpisodeId());
            item.put("title", script.getTitle());
            item.put("createdAt", script.getCreatedAt());
            String content = script.getContent() == null ? "" : script.getContent().trim();
            item.put("preview", content.length() > 160 ? content.substring(0, 160) + "…" : content);
            item.put("wordCount", content.length());
            result.add(item);
        }
        return result;
    }

    /**
     * 获取项目主画布分集（旧入口直进画布用；不存在时惰性创建）
     */
    @GetMapping("/api/workshop/projects/{pid}/main-episode")
    public Episode getMainEpisode(@PathVariable Long pid) {
        guard.checkProject(pid);
        return episodeService.getOrCreateMainEpisode(pid);
    }

    /**
     * 创建分集
     */
    @PostMapping("/api/workshop/projects/{pid}/episodes")
    public Episode createEpisode(@PathVariable Long pid, @RequestBody CreateEpisodeRequest request) {
        guard.checkProject(pid);
        return episodeService.createEpisode(pid, request.getName(), request.getScriptId());
    }

    /**
     * 编辑分集
     */
    @PutMapping("/api/workshop/episodes/{id}")
    public Episode updateEpisode(@PathVariable Long id, @RequestBody UpdateEpisodeRequest request) {
        guard.checkEpisode(id);
        return episodeService.updateEpisode(id, request.getName(), request.getStatus(), request.getScriptId());
    }

    /**
     * 剧集排序（按传入 id 顺序重写 sortOrder）
     */
    @PutMapping("/api/workshop/projects/{pid}/episodes/reorder")
    public List<Episode> reorderEpisodes(@PathVariable Long pid, @RequestBody ReorderEpisodesRequest request) {
        guard.checkProject(pid);
        return episodeService.reorderEpisodes(pid, request.getEpisodeIds());
    }

    /**
     * 「继续创作」指针：记录最近打开的剧集
     */
    @PutMapping("/api/workshop/projects/{pid}/last-episode")
    public ResponseEntity<Void> setLastEpisode(@PathVariable Long pid, @RequestBody LastEpisodeRequest request) {
        guard.checkProject(pid);
        episodeService.markOpened(pid, request.getEpisodeId());
        return ResponseEntity.noContent().build();
    }

    /**
     * 删除分集（级联删除分镜）
     */
    @DeleteMapping("/api/workshop/episodes/{id}")
    public ResponseEntity<Void> deleteEpisode(@PathVariable Long id) {
        guard.checkEpisode(id);
        episodeService.deleteEpisode(id);
        return ResponseEntity.noContent().build();
    }

    // ============================ 剧集拼接导出 ============================

    /**
     * 触发剧集拼接（异步执行）
     */
    @PostMapping("/api/workshop/episodes/{eid}/compose")
    public ResponseEntity<?> composeEpisode(@PathVariable Long eid,
            @RequestBody(required = false) Map<String, Object> body) {
        guard.checkEpisode(eid);
        try {
            // 检查是否有定稿分镜
            List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(eid);
            boolean hasFinalized = shots.stream().anyMatch(s -> s.getStatus() == Shot.Status.COMPLETED && s.getFinalOutputId() != null);
            if (!hasFinalized) {
                return ResponseEntity.badRequest().body(Map.of("error", "没有定稿的分镜视频，无法拼接"));
            }

            // 检查是否有活跃的拼接任务（使用 JPQL 参数传递而非字面量）
            List<GenerationJob> active = jobRepository.findActiveJobs("EPISODE", eid);
            if (!active.isEmpty()) {
                return ResponseEntity.ok(Map.of("jobId", active.get(0).getId(), "status", active.get(0).getStatus().name()));
            }

            // 成片输出规格：画幅（竖屏/横屏）与清晰度；画幅默认跟随项目比例
            String aspectRatio = body != null && body.get("aspectRatio") != null
                    ? String.valueOf(body.get("aspectRatio")) : null;
            if (aspectRatio == null || aspectRatio.isBlank()) {
                aspectRatio = projectRepository.findById(episodeService.getEpisode(eid).getProjectId())
                        .map(prj -> prj.getAspectRatio() == Project.AspectRatio.RATIO_9_16 ? "9:16" : "16:9")
                        .orElse("16:9");
            }
            String resolution = body != null && body.get("resolution") != null
                    ? String.valueOf(body.get("resolution")) : "1080P";
            Map<String, Object> input = new java.util.LinkedHashMap<>();
            input.put("episodeId", eid);
            input.put("aspectRatio", aspectRatio);
            input.put("resolution", resolution);

            // 创建任务
            GenerationJob job = GenerationJob.builder()
                    .type(JobType.COMPOSE_EPISODE)
                    .targetType("EPISODE")
                    .targetId(eid)
                    .episodeId(eid)
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(objectMapper.writeValueAsString(input))
                    .build();
            GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () -> jobRepository.save(job));

            return ResponseEntity.ok(Map.of("jobId", saved.getId(), "status", saved.getStatus().name()));
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            log.error("Failed to compose episode {}: {}", eid, e.getMessage(), e);
            return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
        }
    }

    /**
     * 查询拼接任务状态
     */
    @GetMapping("/api/workshop/episodes/{eid}/compose-status")
    public ResponseEntity<?> getComposeStatus(@PathVariable Long eid) {
        guard.checkEpisode(eid);
        List<GenerationJob> jobs = jobRepository.findByTargetTypeAndTargetIdOrderByCreatedAtDesc("EPISODE", eid);
        if (jobs.isEmpty()) {
            return ResponseEntity.ok(Map.of("status", "NONE"));
        }
        GenerationJob latest = jobs.get(0);
        return ResponseEntity.ok(Map.of(
                "jobId", latest.getId(),
                "status", latest.getStatus(),
                "result", latest.getResult() != null ? latest.getResult() : "",
                "error", latest.getError() != null ? latest.getError() : ""
        ));
    }

    /**
     * 下载合成后的剧集视频（流式输出 + HTTP Range 断点续传，不把成片读入 JVM 堆）
     */
    @GetMapping("/api/workshop/episodes/{eid}/download-composed")
    public ResponseEntity<?> downloadComposed(@PathVariable Long eid, HttpServletRequest request) {
        guard.checkEpisode(eid);
        List<GenerationJob> jobs = jobRepository.findByTargetTypeAndTargetIdOrderByCreatedAtDesc("EPISODE", eid);
        if (jobs.isEmpty() || jobs.get(0).getStatus() != JobStatus.SUCCEEDED || jobs.get(0).getResult() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "剧集尚未合成完成"));
        }
        String result = jobs.get(0).getResult();
        // 判断是文件引用还是 JSON 列表
        if (result.startsWith("[")) {
            // JSON 列表模式，返回每个视频的下载链接
            return ResponseEntity.ok(Map.of("type", "list", "videos", result));
        }
        if (!assetStorage.exists(result)) {
            return ResponseEntity.badRequest().body(Map.of("error", "合成文件不存在"));
        }
        String disposition = "attachment; filename=\"episode-" + eid + "-composed.mp4\"";
        boolean immutable = MediaStreamingHelper.isImmutableUuidFilename(result);
        return MediaStreamingHelper.serveStoredFile(
                assetStorage,
                result,
                MediaType.parseMediaType("video/mp4"),
                disposition,
                immutable,
                request
        );
    }

    /**
     * 合并多个分集到新分集（分镜按原顺序迁移，源分集删除）
     */
    @PostMapping("/api/workshop/projects/{pid}/episodes/merge")
    public Episode mergeEpisodes(@PathVariable Long pid, @RequestBody MergeEpisodeRequest request) {
        guard.checkProject(pid);
        return episodeService.mergeEpisodes(pid, request.getName(), request.getEpisodeIds());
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
        private Long scriptId;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public Episode.Status getStatus() { return status; }
        public void setStatus(Episode.Status status) { this.status = status; }
        public Long getScriptId() { return scriptId; }
        public void setScriptId(Long scriptId) { this.scriptId = scriptId; }
    }

    public static class MergeEpisodeRequest {
        private String name;
        private List<Long> episodeIds;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public List<Long> getEpisodeIds() { return episodeIds; }
        public void setEpisodeIds(List<Long> episodeIds) { this.episodeIds = episodeIds; }
    }

    public static class ReorderEpisodesRequest {
        private List<Long> episodeIds;
        public List<Long> getEpisodeIds() { return episodeIds; }
        public void setEpisodeIds(List<Long> episodeIds) { this.episodeIds = episodeIds; }
    }

    public static class LastEpisodeRequest {
        private Long episodeId;
        public Long getEpisodeId() { return episodeId; }
        public void setEpisodeId(Long episodeId) { this.episodeId = episodeId; }
    }
}
