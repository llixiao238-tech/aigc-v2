package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 画布布局服务
 * 画布布局的服务端持久化：SQLite 单写锁约束下，布局保存为「单行 upsert + 乐观锁」，
 * 前端以 ≥2s 防抖合并高频拖拽操作后整体提交。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CanvasLayoutService {

    /** 布局 JSON 体积上限（约 2MB 字符），防止异常请求拖垮 SQLite */
    private static final int MAX_LAYOUT_JSON_LENGTH = 2_000_000;

    /** 分集画布键格式：episode-<eid> */
    private static final Pattern EPISODE_KEY_PATTERN = Pattern.compile("^episode-(\\d+)$");

    /** 文本节点摘要长度上限（canvas-contents 聚合返回用） */
    private static final int CONTENT_EXCERPT_MAX = 120;

    /** 每块画布保留的历史版本上限 */
    private static final int MAX_VERSIONS_PER_CANVAS = 30;

    /** 自动快照最小间隔（秒）：避免高频拖拽保存把版本表撑爆 */
    private static final long SNAPSHOT_MIN_INTERVAL_SECONDS = 180;

    private final CanvasLayoutRepository canvasLayoutRepository;
    private final CanvasVersionRepository canvasVersionRepository;
    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final OutputRepository outputRepository;
    private final ObjectMapper objectMapper;
    private final ProjectRepository projectRepository;
    private final org.springframework.transaction.support.TransactionTemplate transactionTemplate;
    private final com.aigc.platform.shared.common.SqliteBusyRetry sqliteBusyRetry;

    /**
     * 查询项目的画布布局列表（含 layoutJson，供前端还原画布）
     */
    @Transactional(readOnly = true)
    public List<CanvasLayout> listByProject(Long projectId) {
        if (projectId == null) return List.of();
        return canvasLayoutRepository.findByProjectIdOrderByIdAsc(projectId);
    }

    /**
     * 查询多个项目的画布布局列表（无项目上下文时按当前用户拥有的项目做隔离）
     */
    @Transactional(readOnly = true)
    public List<CanvasLayout> listByProjects(List<Long> projectIds) {
        if (projectIds == null || projectIds.isEmpty()) return List.of();
        return canvasLayoutRepository.findByProjectIdInOrderByIdAsc(projectIds);
    }

    /**
     * 保存画布布局（upsert + 乐观锁）：
     * 行不存在 → 创建（任意 version 均接受，落库 version=1）；
     * 行已存在 → 请求 version 必须与当前值一致，否则视为并发冲突抛 CONFLICT(409)。
     */
    @Transactional
    public CanvasLayout saveLayout(String canvasKey, Long projectId, String title, String layoutJson, Integer version) {
        if (canvasKey == null || canvasKey.isBlank()) {
            throw new BusinessException("INVALID", "画布键不能为空");
        }
        if (layoutJson != null && layoutJson.length() > MAX_LAYOUT_JSON_LENGTH) {
            throw new BusinessException("INVALID", "画布内容过大，保存被拒绝");
        }

        CanvasLayout layout = canvasLayoutRepository.findByCanvasKey(canvasKey).orElse(null);
        if (layout == null) {
            Long episodeId = parseEpisodeId(canvasKey);
            Long resolvedProjectId = episodeId != null
                    ? episodeRepository.findById(episodeId).map(Episode::getProjectId).orElse(projectId)
                    : projectId;
            layout = CanvasLayout.builder()
                    .canvasKey(canvasKey)
                    .projectId(resolvedProjectId)
                    .episodeId(episodeId)
                    .isMain(false)
                    .version(0)
                    .build();
        } else if (version == null || !version.equals(layout.getVersion())) {
            throw new BusinessException("CONFLICT", "画布已在其他窗口被修改，请刷新页面后重试");
        }

        if (title != null && !title.isBlank()) {
            layout.setTitle(title.trim());
        }
        String previousJson = layout.getLayoutJson();
        layout.setLayoutJson(layoutJson != null ? layoutJson : "{}");
        layout.setVersion(layout.getVersion() + 1);
        layout.setUpdatedAt(LocalDateTime.now());
        CanvasLayout saved = canvasLayoutRepository.save(layout);
        touchProject(saved, layoutJson);
        // 快照留存与定稿派生是「可选副作用」，必须放在独立事务里执行：
        // 它们一旦在同事务内写失败（并发保存时极易撞上 SQLITE_BUSY），
        // 事务会被标记 rollback-only，即使 catch 住异常，最终提交仍抛 UnexpectedRollbackException，
        // 表现为「画布保存 500」。独立事务 + 写冲突重试则只回滚副作用本身。
        runOptionalSideEffects(saved);
        syncDeletedOutputs(previousJson, saved.getLayoutJson());
        log.debug("Canvas layout saved: {} (version={})", canvasKey, saved.getVersion());
        return saved;
    }

    /**
     * 画布删除产出节点时同步删除 Output（列表与画布同一份数据）：
     * 对比保存前后的 layoutJson，旧布局中存在、新布局已消失的 outputId 视为被删除，
     * 删除对应 Output；若它是所属分镜的定稿，同时清空 finalOutputId 并回退为草稿。
     * 文件本身不删除（fileRef 可能仍被资产库/其他画布引用）。
     */
    private void syncDeletedOutputs(String previousJson, String currentJson) {
        Set<Long> before = collectOutputIds(previousJson);
        if (before.isEmpty()) return;
        // 空布局保存（画布未加载完成 / 客户端异常）不视为「删除了全部产出」，避免误删
        if (countNodes(currentJson) == 0) {
            log.warn("Skip output sync-delete: incoming canvas layout has no nodes");
            return;
        }
        before.removeAll(collectOutputIds(currentJson));
        if (before.isEmpty()) return;
        for (Long outputId : before) {
            outputRepository.findById(outputId).ifPresent(output -> {
                Long shotId = output.getShotId();
                if (shotId != null) {
                    shotRepository.findById(shotId).ifPresent(shot -> {
                        if (Objects.equals(shot.getFinalOutputId(), outputId)) {
                            shot.setFinalOutputId(null);
                            shot.setStatus(Shot.Status.DRAFT);
                            shotRepository.save(shot);
                        }
                    });
                }
                outputRepository.delete(output);
                log.info("Canvas node removed, output {} deleted (shot {})", outputId, shotId);
            });
        }
    }

    /** 收集布局 JSON 中所有节点的 metadata.outputId */
    private Set<Long> collectOutputIds(String layoutJson) {
        Set<Long> ids = new HashSet<>();
        if (layoutJson == null || layoutJson.isBlank()) return ids;
        try {
            JsonNode nodes = objectMapper.readTree(layoutJson).path("nodes");
            if (nodes.isArray()) {
                for (JsonNode node : nodes) {
                    JsonNode outputId = node.path("metadata").path("outputId");
                    if (outputId.canConvertToLong()) ids.add(outputId.asLong());
                }
            }
        } catch (Exception e) {
            log.warn("Parse canvas layout for output diff failed: {}", e.getMessage());
        }
        return ids;
    }

    /** 布局 JSON 的节点数量（无法解析时返回 0） */
    private int countNodes(String layoutJson) {
        if (layoutJson == null || layoutJson.isBlank()) return 0;
        try {
            JsonNode nodes = objectMapper.readTree(layoutJson).path("nodes");
            return nodes.isArray() ? nodes.size() : 0;
        } catch (Exception e) {
            return 0;
        }
    }

    /**
     * Phase 4（PB10）定稿派生回写：
     * 扫描布局 JSON 中带 shotId 的组 → 其后代中 isFinal=true 且 outputId 指向
     * Output.type==VIDEO 的节点（取首个有效者）→ 与 Shot.finalOutputId 比对，
     * 只在有变化时回写：
     *   - 有新定稿：置该 Output FINAL、同分镜其他 FINAL 降 DRAFT、
     *     Shot.finalOutputId=新值、Shot.status=COMPLETED；
     *   - 派生为空（无 isFinal / 图片 isFinal / 产出不存在）：清 finalOutputId、
     *     status 回退 DRAFT、原 FINAL 降 DRAFT（旧数据"图片定稿"被自然纠正，N44）。
     * 仅处理属于本画布（episode）的 Shot；组未登记 / Shot 不存在一律忽略。
     */
    /**
     * 在独立事务中执行画布保存的可选副作用：
     * 1. 留存历史版本快照（CV-01）；
     * 2. 定稿派生回写 Shot.finalOutputId（Phase 4 PB10）。
     * 任一步失败只回滚该独立事务并记录告警，绝不影响已提交的画布布局。
     */
    private void runOptionalSideEffects(CanvasLayout saved) {
        try {
            sqliteBusyRetry.executeVoid("canvas.sideEffects", () ->
                    transactionTemplate.executeWithoutResult(status -> {
                        saveSnapshot(saved, null, null);
                        deriveFinalOutputs(saved);
                    }));
        } catch (Exception e) {
            log.warn("Canvas side effects failed for {} (layout still saved): {}",
                    saved.getCanvasKey(), e.getMessage());
        }
    }

    /** 画布保存即视为项目有活动：刷新项目更新时间，并在项目无封面时取首张图片作为封面 */
    private void touchProject(CanvasLayout layout, String layoutJson) {
        if (layout.getProjectId() == null) return;
        Project project = projectRepository.findById(layout.getProjectId()).orElse(null);
        if (project == null) return;
        project.setUpdatedAt(LocalDateTime.now());
        if ((project.getCoverImage() == null || project.getCoverImage().isBlank())
                && layoutJson != null && !layoutJson.isBlank()) {
            String cover = extractCoverFileRef(layoutJson);
            if (cover != null) project.setCoverImage(cover);
        }
        projectRepository.save(project);
    }

    /** 取布局内首张图片 fileRef，无图片时回退首个视频 */
    private String extractCoverFileRef(String layoutJson) {
        try {
            JsonNode nodes = objectMapper.readTree(layoutJson).get("nodes");
            if (nodes == null || !nodes.isArray()) return null;
            String videoFallback = null;
            for (JsonNode node : nodes) {
                String type = node.hasNonNull("type") ? node.get("type").asText() : "";
                JsonNode meta = node.get("metadata");
                if (meta == null || !meta.hasNonNull("fileRef")) continue;
                String fileRef = meta.get("fileRef").asText();
                if (fileRef == null || fileRef.isBlank()) continue;
                if ("image".equals(type)) return fileRef;
                if ("video".equals(type) && videoFallback == null) videoFallback = fileRef;
            }
            return videoFallback;
        } catch (Exception e) {
            return null;
        }
    }

    private void deriveFinalOutputs(CanvasLayout layout) {
        Long episodeId = layout.getEpisodeId();
        if (episodeId == null) return;
        String json = layout.getLayoutJson();
        if (json == null || json.isBlank()) return;
        // 快速预筛：布局里既无登记标记也无定稿标记时直接返回，避免高频 PUT 重复解析
        if (!json.contains("shotId") && !json.contains("shot-group") && !json.contains("isFinal")) return;

        JsonNode nodes;
        try {
            JsonNode root = objectMapper.readTree(json);
            nodes = root.get("nodes");
        } catch (Exception e) {
            log.warn("Canvas layout json unreadable for final-output derivation: {}", e.getMessage());
            return;
        }
        if (nodes == null || !nodes.isArray() || nodes.isEmpty()) return;

        // 1) 收集已登记分镜组（type=group 且 metadata.shotId，兼容旧布局 kind=shot-group + entityId）
        Map<String, Long> shotGroupIds = new LinkedHashMap<>();
        Map<String, List<String>> childrenByGroup = new HashMap<>();
        Map<String, JsonNode> nodeById = new HashMap<>();
        for (JsonNode node : nodes) {
            String id = node.hasNonNull("id") ? node.get("id").asText() : null;
            if (id == null) continue;
            nodeById.put(id, node);
            JsonNode meta = node.get("metadata");
            if (meta != null && meta.hasNonNull("groupId")) {
                childrenByGroup.computeIfAbsent(meta.get("groupId").asText(), k -> new ArrayList<>()).add(id);
            }
            String type = node.hasNonNull("type") ? node.get("type").asText() : "";
            if (!"group".equals(type) || meta == null) continue;
            Long shotId = meta.hasNonNull("shotId") ? meta.get("shotId").asLong() : null;
            if (shotId == null || shotId <= 0) {
                String kind = meta.hasNonNull("kind") ? meta.get("kind").asText() : "";
                if ("shot-group".equals(kind) && meta.hasNonNull("entityId")) {
                    shotId = meta.get("entityId").asLong();
                }
            }
            if (shotId != null && shotId > 0) {
                shotGroupIds.put(id, shotId);
            }
        }
        if (shotGroupIds.isEmpty()) return;

        // 2) 逐组递归收集后代，找首个有效定稿节点（isFinal 且 outputId → Output.type==VIDEO）
        for (Map.Entry<String, Long> entry : shotGroupIds.entrySet()) {
            Long derived = findDerivedFinalOutputId(entry.getKey(), childrenByGroup, nodeById);

            Shot shot = shotRepository.findById(entry.getValue()).orElse(null);
            // 仅处理属于本画布的登记（防跨画布误写）
            if (shot == null || !episodeId.equals(shot.getEpisodeId())) continue;

            Long current = shot.getFinalOutputId();
            if (Objects.equals(current, derived)) continue;

            // 有变化才回写：同分镜其他 FINAL 降 DRAFT
            for (Output o : outputRepository.findByShotIdOrderByCreatedAtDesc(shot.getId())) {
                if (Output.Status.FINAL.equals(o.getStatus()) && !o.getId().equals(derived)) {
                    o.setStatus(Output.Status.DRAFT);
                    outputRepository.save(o);
                }
            }
            if (derived != null) {
                outputRepository.findById(derived).ifPresent(o -> {
                    o.setStatus(Output.Status.FINAL);
                    outputRepository.save(o);
                });
                shot.setFinalOutputId(derived);
                shot.setStatus(Shot.Status.COMPLETED);
            } else {
                shot.setFinalOutputId(null);
                shot.setStatus(Shot.Status.DRAFT);
            }
            shot.setUpdatedAt(LocalDateTime.now());
            shotRepository.save(shot);
            log.info("Shot {} finalOutputId derived from canvas {}: {} -> {}",
                    shot.getId(), layout.getCanvasKey(), current, derived);
        }
    }

    /** BFS 收集组内全部后代（含嵌套子组），返回首个有效定稿 outputId（无则 null） */
    private Long findDerivedFinalOutputId(String groupId,
                                          Map<String, List<String>> childrenByGroup,
                                          Map<String, JsonNode> nodeById) {
        List<String> queue = new ArrayList<>(childrenByGroup.getOrDefault(groupId, List.of()));
        java.util.Set<String> visited = new HashSet<>();
        while (!queue.isEmpty()) {
            String next = queue.remove(0);
            if (!visited.add(next)) continue;
            JsonNode node = nodeById.get(next);
            if (node == null) continue;
            // next 自身若是组（嵌套整理组），展开其子节点继续下钻
            queue.addAll(childrenByGroup.getOrDefault(next, List.of()));
            JsonNode meta = node.get("metadata");
            if (meta == null || !meta.path("isFinal").asBoolean(false)) continue;
            if (!meta.hasNonNull("outputId")) continue; // 导入节点等无产出 → 视为无效定稿
            Long outputId = meta.get("outputId").asLong();
            Output output = outputRepository.findById(outputId).orElse(null);
            // 只接受视频（N44）：图片定稿无效
            if (output != null && output.getType() == Output.Type.VIDEO) {
                return outputId;
            }
        }
        return null;
    }

    /**
     * 留存画布历史版本（CV-01）
     * 自动快照策略：内容与最近一份相同、或距最近一份不足最小间隔时跳过；
     * 传入 label 视为手动快照，不受节流限制。
     */
    @Transactional
    public CanvasVersion saveSnapshot(CanvasLayout layout, String label, Long userId) {
        if (layout == null || layout.getCanvasKey() == null) return null;
        String json = layout.getLayoutJson();
        if (json == null || json.isBlank() || "{}".equals(json.trim())) return null;

        CanvasVersion latest = canvasVersionRepository
                .findFirstByCanvasKeyOrderByIdDesc(layout.getCanvasKey()).orElse(null);
        boolean explicit = label != null && !label.isBlank();
        if (!explicit && latest != null) {
            boolean sameContent = json.equals(latest.getLayoutJson());
            boolean tooSoon = latest.getCreatedAt() != null
                    && latest.getCreatedAt().isAfter(LocalDateTime.now().minusSeconds(SNAPSHOT_MIN_INTERVAL_SECONDS));
            if (sameContent || tooSoon) return latest;
        }

        CanvasVersion version = CanvasVersion.builder()
                .canvasKey(layout.getCanvasKey())
                .projectId(layout.getProjectId())
                .layoutVersion(layout.getVersion() == null ? 0 : layout.getVersion())
                .title(layout.getTitle())
                .layoutJson(json)
                .createdBy(userId)
                .label(explicit ? label.trim() : null)
                .build();
        CanvasVersion saved = canvasVersionRepository.save(version);
        pruneVersions(layout.getCanvasKey());
        log.debug("Canvas version saved: {} (v{}, label={})", layout.getCanvasKey(), saved.getLayoutVersion(), label);
        return saved;
    }

    /** 按画布键查询布局（不存在返回 null） */
    @Transactional(readOnly = true)
    public CanvasLayout findByKey(String canvasKey) {
        return canvasKey == null ? null : canvasLayoutRepository.findByCanvasKey(canvasKey).orElse(null);
    }

    /** 查询单个历史版本 */
    @Transactional(readOnly = true)
    public CanvasVersion getVersion(Long versionId) {
        return canvasVersionRepository.findById(versionId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "历史版本不存在"));
    }

    /** 查询画布历史版本列表（不含布局正文，避免响应过大） */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listVersions(String canvasKey) {
        List<Map<String, Object>> result = new ArrayList<>();
        for (CanvasVersion version : canvasVersionRepository.findTop30ByCanvasKeyOrderByIdDesc(canvasKey)) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", version.getId());
            item.put("layoutVersion", version.getLayoutVersion());
            item.put("title", version.getTitle());
            item.put("label", version.getLabel());
            item.put("createdBy", version.getCreatedBy());
            item.put("createdAt", version.getCreatedAt());
            item.put("size", version.getLayoutJson() == null ? 0 : version.getLayoutJson().length());
            result.add(item);
        }
        return result;
    }

    /**
     * 回滚到指定历史版本
     * 覆盖前自动为当前内容留一份「恢复前备份」，保证恢复动作本身可撤销。
     */
    @Transactional
    public CanvasLayout restoreVersion(Long versionId, Long userId) {
        CanvasVersion version = canvasVersionRepository.findById(versionId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "历史版本不存在"));
        CanvasLayout layout = canvasLayoutRepository.findByCanvasKey(version.getCanvasKey())
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "画布不存在，无法恢复"));

        saveSnapshot(layout, "恢复前备份", userId);

        String json = version.getLayoutJson() == null || version.getLayoutJson().isBlank() ? "{}" : version.getLayoutJson();
        layout.setLayoutJson(json);
        if (version.getTitle() != null && !version.getTitle().isBlank()) {
            layout.setTitle(version.getTitle());
        }
        layout.setVersion(layout.getVersion() + 1);
        layout.setUpdatedAt(LocalDateTime.now());
        CanvasLayout saved = canvasLayoutRepository.save(layout);
        touchProject(saved, json);
        try {
            deriveFinalOutputs(saved);
        } catch (Exception e) {
            log.warn("Final-output derivation failed after restore {}: {}", versionId, e.getMessage());
        }
        log.info("Canvas {} restored from version {} by user {}", saved.getCanvasKey(), versionId, userId);
        return saved;
    }

    /** 只保留最近的若干份版本 */
    private void pruneVersions(String canvasKey) {
        List<CanvasVersion> all = canvasVersionRepository.findByCanvasKeyOrderByIdAsc(canvasKey);
        int extra = all.size() - MAX_VERSIONS_PER_CANVAS;
        for (int i = 0; i < extra; i++) {
            canvasVersionRepository.delete(all.get(i));
        }
    }

    /**
     * Phase 4（PB6）隐性素材库聚合：实时读取本项目全部画布的 layout_json，
     * 解析 nodes，按 fileRef / 正文去重后返回内容清单。
     * 只读、不落库、不加索引；文本返回 excerpt（≤120 字），媒体只返回 fileRef + 标题。
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> getCanvasContents(Long projectId) {
        List<Map<String, Object>> result = new ArrayList<>();
        java.util.Set<String> seenMedia = new HashSet<>();
        java.util.Set<String> seenText = new HashSet<>();
        for (CanvasLayout layout : canvasLayoutRepository.findByProjectIdOrderByIdAsc(projectId)) {
            String json = layout.getLayoutJson();
            if (json == null || json.isBlank()) continue;
            JsonNode nodes;
            try {
                JsonNode root = objectMapper.readTree(json);
                nodes = root.get("nodes");
            } catch (Exception e) {
                continue;
            }
            if (nodes == null || !nodes.isArray()) continue;
            for (JsonNode node : nodes) {
                String type = node.hasNonNull("type") ? node.get("type").asText() : "";
                JsonNode meta = node.get("metadata");
                String nodeId = node.hasNonNull("id") ? node.get("id").asText() : null;
                String nodeTitle = node.hasNonNull("title") ? node.get("title").asText() : "";
                if ("image".equals(type) || "video".equals(type)) {
                    String fileRef = meta != null && meta.hasNonNull("fileRef")
                            ? meta.get("fileRef").asText() : null;
                    if (fileRef == null || fileRef.isBlank() || !seenMedia.add(fileRef)) continue;
                    Map<String, Object> item = new HashMap<>();
                    item.put("nodeId", nodeId);
                    item.put("nodeTitle", nodeTitle);
                    item.put("type", type);
                    item.put("fileRef", fileRef);
                    item.put("canvasKey", layout.getCanvasKey());
                    item.put("canvasTitle", layout.getTitle());
                    result.add(item);
                } else if ("text".equals(type)) {
                    String content = meta != null && meta.hasNonNull("content")
                            ? meta.get("content").asText() : null;
                    if (content == null || content.isBlank() || !seenText.add(content.trim())) continue;
                    String flat = content.replace("\r", " ").replace("\n", " ").trim();
                    String excerpt = flat.length() > CONTENT_EXCERPT_MAX
                            ? flat.substring(0, CONTENT_EXCERPT_MAX) + "…" : flat;
                    Map<String, Object> item = new HashMap<>();
                    item.put("nodeId", nodeId);
                    item.put("nodeTitle", nodeTitle);
                    item.put("type", "text");
                    item.put("excerpt", excerpt);
                    item.put("canvasKey", layout.getCanvasKey());
                    item.put("canvasTitle", layout.getTitle());
                    result.add(item);
                }
            }
        }
        return result;
    }

    /**
     * 确保主画布布局存在（项目创建/主画布判定时调用，幂等）：
     * 主画布键固定为 episode-<主画布分集id>，isMain 仅由此路径与迁移逻辑写入；
     * 标记前清除同项目其他 isMain，保证每个项目至多一块主画布。
     */
    @Transactional
    public CanvasLayout ensureMainCanvasLayout(Long projectId, Long episodeId, String title) {
        canvasLayoutRepository.findByProjectIdAndIsMainTrue(projectId).forEach(layout -> {
            if (!episodeId.equals(layout.getEpisodeId())) {
                layout.setIsMain(false);
                canvasLayoutRepository.save(layout);
            }
        });
        String canvasKey = "episode-" + episodeId;
        CanvasLayout layout = canvasLayoutRepository.findByCanvasKey(canvasKey).orElse(null);
        if (layout == null) {
            layout = CanvasLayout.builder()
                    .canvasKey(canvasKey)
                    .projectId(projectId)
                    .episodeId(episodeId)
                    .isMain(true)
                    .title(title != null && !title.isBlank() ? title.trim() : "主画布")
                    .layoutJson("{}")
                    .version(0)
                    .build();
        } else {
            layout.setIsMain(true);
            if (title != null && !title.isBlank()) layout.setTitle(title.trim());
        }
        layout.setUpdatedAt(LocalDateTime.now());
        return canvasLayoutRepository.save(layout);
    }

    /** 判断分集是否为主画布 */
    @Transactional(readOnly = true)
    public boolean isMainCanvas(Long episodeId) {
        return canvasLayoutRepository.findByEpisodeId(episodeId)
                .map(CanvasLayout::getIsMain)
                .orElse(false);
    }

    private Long parseEpisodeId(String canvasKey) {
        Matcher matcher = EPISODE_KEY_PATTERN.matcher(canvasKey);
        return matcher.matches() ? Long.parseLong(matcher.group(1)) : null;
    }
}