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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 剧情大纲版本服务：保存快照、计算版本间差异、提供历史版本读取
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OutlineVersionService {

    private final OutlineVersionRepository repository;
    private final ObjectMapper objectMapper;

    /**
     * 创建新版本（基于当前最新版本计算差异）
     */
    @Transactional
    public Map<String, Object> createVersion(Long projectId, String outlineJson, OutlineVersion.Source source) {
        if (outlineJson == null || outlineJson.isBlank()) {
            throw new BusinessException("EMPTY_OUTLINE", "剧情大纲为空，无法保存版本");
        }
        OutlineVersion prev = repository.findFirstByProjectIdOrderByVersionNoDesc(projectId).orElse(null);
        int versionNo = prev == null ? 1 : (prev.getVersionNo() == null ? 0 : prev.getVersionNo()) + 1;
        List<Map<String, String>> changes = diff(prev == null ? null : prev.getOutlineJson(), outlineJson);

        OutlineVersion version = OutlineVersion.builder()
                .projectId(projectId)
                .versionNo(versionNo)
                .outlineJson(outlineJson)
                .source(source == null ? OutlineVersion.Source.MANUAL : source)
                .changeSummary(writeJson(changes))
                .createdAt(LocalDateTime.now())
                .build();
        repository.save(version);
        log.info("剧情大纲版本已保存：project={}, v{}, changes={}", projectId, versionNo, changes.size());
        return toView(version, changes);
    }

    /** 版本列表（不含大纲正文） */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(Long projectId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (OutlineVersion v : repository.findByProjectIdOrderByVersionNoDesc(projectId)) {
            out.add(toView(v, parseChanges(v.getChangeSummary())));
        }
        return out;
    }

    /** 版本详情（含大纲正文与变更说明） */
    @Transactional(readOnly = true)
    public Map<String, Object> detail(Long projectId, Long versionId) {
        OutlineVersion v = repository.findByIdAndProjectId(versionId, projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "版本不存在: " + versionId));
        Map<String, Object> view = toView(v, parseChanges(v.getChangeSummary()));
        view.put("outlineJson", v.getOutlineJson());
        return view;
    }

    /** 删除指定版本 */
    @Transactional
    public void delete(Long projectId, Long versionId) {
        OutlineVersion v = repository.findByIdAndProjectId(versionId, projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "版本不存在: " + versionId));
        repository.delete(v);
        log.info("剧情大纲版本已删除：project={}, v{}", projectId, v.getVersionNo());
    }

    // ==================================================================
    // 差异计算
    // ==================================================================

    private List<Map<String, String>> diff(String prevJson, String nextJson) {
        List<Map<String, String>> changes = new ArrayList<>();
        JsonNode prev = parse(prevJson);
        JsonNode next = parse(nextJson);
        if (prev == null) {
            Map<String, String> row = new LinkedHashMap<>();
            row.put("field", "整篇大纲");
            row.put("type", "created");
            row.put("before", "");
            row.put("after", "初始版本");
            changes.add(row);
            return changes;
        }
        compareText(changes, "一句话故事", prev.path("logline").asText(""), next.path("logline").asText(""));
        compareText(changes, "核心看点", joinArray(prev.path("highlights")), joinArray(next.path("highlights")));
        compareText(changes, "世界观", joinWorld(prev.path("world")), joinWorld(next.path("world")));
        compareText(changes, "故事线主线", prev.path("storyline").path("main").asText(""),
                next.path("storyline").path("main").asText(""));
        compareText(changes, "故事线阶段", joinStages(prev.path("storyline").path("stages")),
                joinStages(next.path("storyline").path("stages")));
        return changes;
    }

    private void compareText(List<Map<String, String>> changes, String field, String before, String after) {
        String b = before == null ? "" : before.trim();
        String a = after == null ? "" : after.trim();
        if (b.equals(a)) return;
        Map<String, String> row = new LinkedHashMap<>();
        row.put("field", field);
        row.put("type", b.isEmpty() ? "added" : a.isEmpty() ? "removed" : "modified");
        row.put("before", truncate(b));
        row.put("after", truncate(a));
        changes.add(row);
    }

    private String joinArray(JsonNode arr) {
        if (arr == null || !arr.isArray()) return "";
        List<String> parts = new ArrayList<>();
        for (JsonNode n : arr) {
            String v = n.asText("").trim();
            if (!v.isEmpty()) parts.add(v);
        }
        return String.join("、", parts);
    }

    private String joinWorld(JsonNode arr) {
        if (arr == null || !arr.isArray()) return "";
        List<String> parts = new ArrayList<>();
        for (JsonNode n : arr) {
            String label = n.path("label").asText("").trim();
            String value = n.path("value").asText("").trim();
            if (label.isEmpty() && value.isEmpty()) continue;
            parts.add(label + "：" + value);
        }
        return String.join("；", parts);
    }

    private String joinStages(JsonNode arr) {
        if (arr == null || !arr.isArray()) return "";
        List<String> parts = new ArrayList<>();
        for (JsonNode n : arr) {
            String label = n.path("label").asText("").trim();
            String desc = n.path("desc").asText("").trim();
            if (label.isEmpty() && desc.isEmpty()) continue;
            parts.add(label + "：" + desc);
        }
        return String.join("；", parts);
    }

    private String truncate(String text) {
        if (text == null) return "";
        return text.length() > 120 ? text.substring(0, 120) + "…" : text;
    }

    private JsonNode parse(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return objectMapper.readTree(json);
        } catch (Exception e) {
            return null;
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            return "[]";
        }
    }

    private List<Map<String, String>> parseChanges(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            JsonNode arr = objectMapper.readTree(json);
            List<Map<String, String>> out = new ArrayList<>();
            for (JsonNode n : arr) {
                Map<String, String> row = new LinkedHashMap<>();
                row.put("field", n.path("field").asText(""));
                row.put("type", n.path("type").asText(""));
                row.put("before", n.path("before").asText(""));
                row.put("after", n.path("after").asText(""));
                out.add(row);
            }
            return out;
        } catch (Exception e) {
            return List.of();
        }
    }

    private Map<String, Object> toView(OutlineVersion v, List<Map<String, String>> changes) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", v.getId());
        out.put("versionNo", v.getVersionNo());
        out.put("source", v.getSource());
        out.put("sourceLabel", switch (v.getSource() == null ? OutlineVersion.Source.MANUAL : v.getSource()) {
            case AGENT_CREATE -> "创作 Agent 生成";
            case AGENT_EDIT -> "创作 Agent 修改";
            default -> "手动保存";
        });
        out.put("createdAt", v.getCreatedAt() == null ? null : v.getCreatedAt().toString());
        out.put("changes", changes);
        return out;
    }
}
