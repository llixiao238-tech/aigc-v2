package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.TaskRunner;
import com.aigc.platform.shared.token.TokenRecord;
import com.aigc.platform.shared.token.TokenRecordRepository;
import com.aigc.platform.workshop.Episode;
import com.aigc.platform.workshop.EpisodeRepository;
import com.aigc.platform.workshop.Output;
import com.aigc.platform.workshop.OutputRepository;
import com.aigc.platform.workshop.Project;
import com.aigc.platform.workshop.ProjectRepository;
import com.aigc.platform.workshop.Shot;
import com.aigc.platform.workshop.ShotRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.File;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 班级作业看板服务
 *
 * 与 ClassGroupService#getClassStats 的区别：那边是「汇总口径」（一共多少条、多少积分），
 * 这边是「逐任务口径」（每条任务的排队位置、执行耗时、成片、失败归因），
 * 教室大屏和学生排查都靠它。
 *
 * 状态口径依赖 TaskRunner 的调度模型：RUNNING 恒等于真在执行，PENDING 恒等于在排队，
 * 不需要再靠线程池槽位反推。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ClassJobMonitorService {

    /** 单次返回的最大任务条数（防止历史班级把接口拖垮） */
    private static final int MAX_ROWS = 300;

    /**
     * 批次断点：相邻任务提交间隔超过该分钟数，视为新的一次课堂。
     * 课堂场景下一批任务在秒级内同时提交，跨批间隔通常是课间或隔天，10 分钟足够区分。
     */
    private static final int BATCH_GAP_MINUTES = 10;

    private final ClassGroupService classGroupService;
    private final ClassStudentRepository classStudentRepository;
    private final GenerationJobRepository jobRepository;
    private final TokenRecordRepository tokenRecordRepository;
    private final ShotRepository shotRepository;
    private final EpisodeRepository episodeRepository;
    private final ProjectRepository projectRepository;
    private final OutputRepository outputRepository;
    private final TaskRunner taskRunner;
    private final ObjectMapper objectMapper;

    @Value("${app.storage.root-dir:data}")
    private String storageRootDir;

    /* ============================ 看板主查询 ============================ */

    /**
     * 看板主查询。
     *
     * @param scope      latest=只看最近一批（默认） / all=全部历史 / batch=指定批次
     * @param batchIndex 1-based 批次序号，仅在 scope=batch 时生效
     */
    public Board getBoard(Long classId, UserAccount operator, String scope, Integer batchIndex) {
        ClassGroup group = classGroupService.requireClassAccess(classId, operator);
        List<ClassStudent> members = classStudentRepository.findByClassId(classId);

        Map<Long, String> studentNames = new LinkedHashMap<>();
        for (ClassStudent cs : members) {
            studentNames.put(cs.getStudentId(), cs.getStudentName());
        }
        List<Long> studentIds = new ArrayList<>(studentNames.keySet());

        List<GenerationJob> allJobs = studentIds.isEmpty()
                ? List.of()
                : new ArrayList<>(jobRepository.findByUserIdIn(studentIds));
        allJobs.sort(Comparator.comparing(GenerationJob::getCreatedAt,
                Comparator.nullsLast(Comparator.naturalOrder())));

        // 批次切分：先把全部任务切成批次，再按 scope 选出本次要看的范围。
        // 这样切换批次时，队列位次与所有汇总指标都只针对当前视图，不会把别的课堂算进来。
        List<List<GenerationJob>> batches = splitBatches(allJobs);
        int selectedIndex = resolveBatchIndex(batches.size(), scope, batchIndex);
        List<GenerationJob> scoped = selectedIndex > 0
                ? new ArrayList<>(batches.get(selectedIndex - 1))
                : new ArrayList<>(allJobs);

        // 队列位置：PENDING 按创建时间升序，1 表示下一个被领取
        Map<Long, Integer> queuePosition = new HashMap<>();
        int cursor = 0;
        for (GenerationJob job : scoped) {
            if (job.getStatus() == JobStatus.PENDING) {
                queuePosition.put(job.getId(), ++cursor);
            }
        }

        // 汇总口径在截断之前统计，避免只统计到前 300 条
        int queued = 0;
        int succeeded = 0;
        int failed = 0;
        int cancelled = 0;
        LocalDateTime firstSubmitted = null;
        LocalDateTime lastFinished = null;
        for (GenerationJob job : scoped) {
            switch (job.getStatus()) {
                case PENDING -> queued++;
                case SUCCEEDED -> succeeded++;
                case FAILED -> failed++;
                case CANCELLED -> cancelled++;
                default -> { }
            }
            if (job.getStatus() != JobStatus.PENDING && job.getStatus() != JobStatus.RUNNING) {
                if (job.getFinishedAt() != null
                        && (lastFinished == null || job.getFinishedAt().isAfter(lastFinished))) {
                    lastFinished = job.getFinishedAt();
                }
            }
            if (firstSubmitted == null || job.getCreatedAt().isBefore(firstSubmitted)) {
                firstSubmitted = job.getCreatedAt();
            }
        }

        List<GenerationJob> rows = scoped.stream()
                .sorted(Comparator.comparing(GenerationJob::getId,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .limit(MAX_ROWS)
                .toList();

        // 批量回填：分镜 / 分集 / 项目 / 产物 / 平台积分
        Set<Long> jobIds = new HashSet<>();
        Set<Long> shotIds = new HashSet<>();
        for (GenerationJob job : rows) {
            jobIds.add(job.getId());
            if (job.getTargetId() != null && job.getTargetId() > 0) {
                shotIds.add(job.getTargetId());
            }
        }
        Map<Long, Output> outputByJob = jobIds.isEmpty() ? Map.of()
                : outputRepository.findByJobIdIn(new ArrayList<>(jobIds)).stream()
                        .filter(o -> o.getJobId() != null)
                        .collect(Collectors.toMap(Output::getJobId, Function.identity(), (a, b) -> a));
        Map<Long, Integer> platformTokensByJob = jobIds.isEmpty() ? Map.of()
                : tokenRecordRepository.findByJobIdIn(new ArrayList<>(jobIds)).stream()
                        .filter(r -> r.getJobId() != null)
                        .collect(Collectors.groupingBy(TokenRecord::getJobId,
                                Collectors.summingInt(TokenRecord::getTokenCount)));
        Map<Long, Shot> shotById = shotIds.isEmpty() ? Map.of()
                : shotRepository.findAllById(shotIds).stream()
                        .collect(Collectors.toMap(Shot::getId, Function.identity(), (a, b) -> a));
        Set<Long> episodeIds = shotById.values().stream().map(Shot::getEpisodeId).collect(Collectors.toSet());
        Map<Long, Episode> episodeById = episodeIds.isEmpty() ? Map.of()
                : episodeRepository.findAllById(episodeIds).stream()
                        .collect(Collectors.toMap(Episode::getId, Function.identity(), (a, b) -> a));
        Set<Long> projectIds = episodeById.values().stream().map(Episode::getProjectId).collect(Collectors.toSet());
        Map<Long, Project> projectById = projectIds.isEmpty() ? Map.of()
                : projectRepository.findAllById(projectIds).stream()
                        .collect(Collectors.toMap(Project::getId, Function.identity(), (a, b) -> a));

        LocalDateTime now = LocalDateTime.now();
        List<JobRow> jobRows = new ArrayList<>(rows.size());
        for (GenerationJob job : rows) {
            Shot shot = job.getTargetId() != null ? shotById.get(job.getTargetId()) : null;
            Episode episode = shot != null ? episodeById.get(shot.getEpisodeId()) : null;
            Project project = episode != null ? projectById.get(episode.getProjectId()) : null;
            Output output = outputByJob.get(job.getId());

            JsonNode input = readJson(job.getInput());
            String model = text(input, "model");
            String resolution = text(input, "resolution");
            Integer duration = input != null && input.hasNonNull("duration") ? input.get("duration").asInt() : null;
            String prompt = text(input, "prompt");

            Long execMs = null;
            if (job.getStartedAt() != null) {
                LocalDateTime end = job.getFinishedAt() != null ? job.getFinishedAt() : now;
                execMs = Math.max(0, Duration.between(job.getStartedAt(), end).toMillis());
            }
            Long queueWaitMs = null;
            if (job.getStartedAt() != null && job.getCreatedAt() != null) {
                queueWaitMs = Math.max(0, Duration.between(job.getCreatedAt(), job.getStartedAt()).toMillis());
            }

            String error = job.getError();
            jobRows.add(new JobRow(
                    job.getId(),
                    job.getUserId(),
                    studentNames.getOrDefault(job.getUserId(), "未知学生"),
                    job.getType() != null ? job.getType().name() : null,
                    job.getStatus().name(),
                    stageOf(job.getStatus()),
                    job.getTargetId(),
                    shot != null ? shot.getTitle() : null,
                    episode != null ? episode.getId() : null,
                    episode != null ? episode.getName() : null,
                    project != null ? project.getId() : null,
                    project != null ? project.getName() : null,
                    model,
                    resolution,
                    duration,
                    shorten(prompt, 80),
                    format(job.getCreatedAt()),
                    format(job.getStartedAt()),
                    format(job.getFinishedAt()),
                    queueWaitMs,
                    execMs,
                    job.getRetryCount(),
                    queuePosition.get(job.getId()),
                    platformTokensByJob.getOrDefault(job.getId(), 0),
                    output != null ? output.getId() : null,
                    output != null ? output.getFileRef() : null,
                    output != null ? fileSize(output.getFileRef()) : null,
                    output != null ? "/api/admin/classes/" + classId + "/outputs/" + output.getId() + "/stream" : null,
                    error,
                    errorLayerOf(error),
                    errorHintOf(error)
            ));
        }

        Long wallClockMs = null;
        if (firstSubmitted != null && lastFinished != null) {
            wallClockMs = Math.max(0, Duration.between(firstSubmitted, lastFinished).toMillis());
        }

        long platformTokenTotal = jobRows.stream().mapToLong(r -> r.platformTokens() == null ? 0 : r.platformTokens()).sum();

        return new Board(
                group.getId(), group.getName(), group.getTokenBalance(),
                members.size(),
                taskRunner.getMaxConcurrentJobs(),
                taskRunner.getInFlight(),
                queued,
                scoped.size(),
                succeeded, failed, cancelled,
                platformTokenTotal,
                wallClockMs,
                format(now),
                selectedIndex > 0 ? "batch" : "all",
                selectedIndex > 0 ? selectedIndex : null,
                allJobs.size(),
                describeBatches(batches),
                jobRows
        );
    }

    /* ============================ 成片访问 ============================ */

    /**
     * 教师看板播放成片：校验该产出属于本班学生
     * （学生端走 ProjectAccessGuard 的项目归属，教师不是项目 owner，所以单独开一条班级校验）
     */
    public Output requireClassOutput(Long classId, Long outputId, UserAccount operator) {
        classGroupService.requireClassAccess(classId, operator);
        Output output = outputRepository.findById(outputId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "产出不存在: " + outputId));
        Set<Long> studentIds = classStudentRepository.findByClassId(classId).stream()
                .map(ClassStudent::getStudentId).collect(Collectors.toSet());
        Long ownerId = null;
        Shot shot = output.getShotId() != null && output.getShotId() > 0
                ? shotRepository.findById(output.getShotId()).orElse(null) : null;
        if (shot != null) {
            Episode episode = episodeRepository.findById(shot.getEpisodeId()).orElse(null);
            if (episode != null) {
                Project project = projectRepository.findById(episode.getProjectId()).orElse(null);
                if (project != null) {
                    ownerId = project.getOwnerId();
                }
            }
        }
        if (ownerId == null && output.getJobId() != null) {
            ownerId = jobRepository.findById(output.getJobId()).map(GenerationJob::getUserId).orElse(null);
        }
        if (ownerId == null || !studentIds.contains(ownerId)) {
            throw new BusinessException("FORBIDDEN", "该产出不属于本班学生");
        }
        return output;
    }

    /* ============================ 辅助方法 ============================ */

    /**
     * 批次切分：按提交时间升序扫描，相邻间隔超过 {@link #BATCH_GAP_MINUTES} 分钟即断批。
     * 课堂场景下一批任务在秒级内同时提交，断点只在课间 / 隔天出现，因此这个阈值足够稳。
     */
    private static List<List<GenerationJob>> splitBatches(List<GenerationJob> sorted) {
        List<List<GenerationJob>> out = new ArrayList<>();
        if (sorted == null || sorted.isEmpty()) {
            return out;
        }
        List<GenerationJob> current = new ArrayList<>();
        LocalDateTime prev = null;
        for (GenerationJob job : sorted) {
            LocalDateTime t = job.getCreatedAt();
            if (prev != null && t != null
                    && Duration.between(prev, t).toMinutes() > BATCH_GAP_MINUTES) {
                if (!current.isEmpty()) {
                    out.add(current);
                }
                current = new ArrayList<>();
            }
            current.add(job);
            if (t != null) {
                prev = t;
            }
        }
        if (!current.isEmpty()) {
            out.add(current);
        }
        return out;
    }

    /**
     * 决定本次要看哪一批，返回 1-based 序号；返回 0 表示全部历史。
     * 默认（scope 为空或 latest）取最近一批，指定序号越界时回落到最近一批。
     */
    private static int resolveBatchIndex(int batchCount, String scope, Integer batchIndex) {
        if (batchCount <= 0) {
            return 0;
        }
        if ("all".equalsIgnoreCase(scope)) {
            return 0;
        }
        if ("batch".equalsIgnoreCase(scope) && batchIndex != null) {
            if (batchIndex >= 1 && batchIndex <= batchCount) {
                return batchIndex;
            }
            return batchCount;
        }
        return batchCount;
    }

    /** 批次概览：每批的起止时间与结果分布，供前端下拉切换 */
    private static List<BatchInfo> describeBatches(List<List<GenerationJob>> batches) {
        List<BatchInfo> out = new ArrayList<>(batches.size());
        for (int i = 0; i < batches.size(); i++) {
            List<GenerationJob> b = batches.get(i);
            int succeeded = 0;
            int failed = 0;
            int cancelled = 0;
            LocalDateTime start = null;
            LocalDateTime end = null;
            for (GenerationJob job : b) {
                if (job.getStatus() != null) {
                    switch (job.getStatus()) {
                        case SUCCEEDED -> succeeded++;
                        case FAILED -> failed++;
                        case CANCELLED -> cancelled++;
                        default -> { }
                    }
                }
                LocalDateTime created = job.getCreatedAt();
                if (created != null && (start == null || created.isBefore(start))) {
                    start = created;
                }
                LocalDateTime finished = job.getFinishedAt();
                if (finished != null && (end == null || finished.isAfter(end))) {
                    end = finished;
                }
            }
            out.add(new BatchInfo(i + 1, format(start), format(end),
                    b.size(), succeeded, failed, cancelled, i == batches.size() - 1));
        }
        return out;
    }

    private static String stageOf(JobStatus status) {
        return switch (status) {
            case PENDING -> "QUEUED";
            case RUNNING -> "EXECUTING";
            case SUCCEEDED -> "DONE";
            case FAILED -> "FAILED";
            case CANCELLED -> "CANCELLED";
        };
    }

    /**
     * 失败分层：把各层抛出的异常文本归到 PLATFORM / SCHEDULER / PROVIDER / ARTIFACT / OTHER。
     * 只做关键词归类，原始文本原样返回给前端，便于下钻查根因。
     */
    static String errorLayerOf(String error) {
        if (error == null || error.isBlank()) {
            return null;
        }
        String e = error.toLowerCase(Locale.ROOT);
        if (e.contains("余额不足") || e.contains("insufficient") || e.contains("积分不足")
                || e.contains("too_many_active_jobs") || e.contains("job_already_running")
                || e.contains("forbidden") || e.contains("unauthorized") || e.contains("无权")
                || e.contains("参数") || e.contains("invalid")) {
            return "PLATFORM";
        }
        if (e.contains("sqlite_busy") || e.contains("database is locked") || e.contains("busy_snapshot")
                || e.contains("interrupted by process restart") || e.contains("cancel")
                || e.contains("deadlock")) {
            return "SCHEDULER";
        }
        if (e.contains("429") || e.contains("rate limit") || e.contains("限流")
                || e.contains("timeout") || e.contains("timed out") || e.contains("超时")
                || e.contains("blocked") || e.contains("任务失败") || e.contains("500")
                || e.contains("502") || e.contains("503") || e.contains("积分预占")
                || e.contains("point")) {
            return "PROVIDER";
        }
        if (e.contains("download") || e.contains("落盘") || e.contains("写入")
                || e.contains("storage") || e.contains("存储") || e.contains("file")) {
            return "ARTIFACT";
        }
        return "OTHER";
    }

    private static String errorHintOf(String error) {
        return switch (String.valueOf(errorLayerOf(error))) {
            case "PLATFORM" -> "平台层：余额、权限、去重或参数校验拦截";
            case "SCHEDULER" -> "调度层：排队/取消/写锁/重启中断";
            case "PROVIDER" -> "供应商层：限流、超时、任务失败或积分异常";
            case "ARTIFACT" -> "产物层：下载或落盘失败";
            case "OTHER" -> "未归类：需查看原始错误";
            default -> null;
        };
    }

    private JsonNode readJson(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readTree(json);
        } catch (Exception e) {
            return null;
        }
    }

    private static String text(JsonNode node, String field) {
        if (node == null || !node.hasNonNull(field)) {
            return null;
        }
        String v = node.get(field).asText();
        return v == null || v.isBlank() ? null : v;
    }

    private static String shorten(String s, int max) {
        if (s == null) {
            return null;
        }
        return s.length() <= max ? s : s.substring(0, max) + "…";
    }

    private static String format(LocalDateTime t) {
        return t == null ? null : t.toString();
    }

    private Long fileSize(String fileRef) {
        if (fileRef == null || fileRef.isBlank()) {
            return null;
        }
        try {
            File f = new File(storageRootDir, fileRef);
            return f.exists() ? f.length() : null;
        } catch (Exception e) {
            return null;
        }
    }

    /* ============================ DTO ============================ */

    /**
     * 看板返回体。
     *
     * <p>scope / batchIndex / allTotal / batches 是本轮新增的批次口径：
     * 默认只统计最近一次课堂（scope=batch），避免一个学期的历史混在一起，
     * 把「成功率 62/62」显示成「93/123」。
     */
    public record Board(Long classId, String className, Long classBalance,
                        int studentCount,
                        int maxConcurrent, int executing, int queued,
                        int total, int succeeded, int failed, int cancelled,
                        long platformTokens, Long wallClockMs,
                        String generatedAt,
                        String scope,
                        Integer batchIndex,
                        int allTotal,
                        List<BatchInfo> batches,
                        List<JobRow> jobs) {}

    /** 批次概览：一次课堂提交形成的一批任务 */
    public record BatchInfo(int index, String startAt, String endAt,
                            int total, int succeeded, int failed, int cancelled,
                            boolean latest) {}

    public record JobRow(Long jobId, Long studentId, String studentName,
                         String type, String status, String stage,
                         Long shotId, String shotTitle,
                         Long episodeId, String episodeName,
                         Long projectId, String projectName,
                         String model, String resolution, Integer duration, String promptBrief,
                         String submittedAt, String startedAt, String finishedAt,
                         Long queueWaitMs, Long execMs, Integer retryCount, Integer queuePosition,
                         Integer platformTokens,
                         Long outputId, String outputRef, Long outputBytes, String outputUrl,
                         String error, String errorLayer, String errorHint) {}
}
