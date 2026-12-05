package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 分集剧本版本服务
 * 版本策略与剧情大纲一致：手动保存/ AI 产出一版，日常编辑只更新当前正文。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ScriptVersionService {

    private final ScriptVersionRepository versionRepository;
    private final ScriptRepository scriptRepository;

    /**
     * 为剧本创建版本快照。
     *
     * @param scriptId 剧本 ID
     * @param content  传入正文时先更新剧本正文再建版本；为空则使用剧本当前正文
     * @param source   版本来源
     */
    @Transactional
    public Map<String, Object> createVersion(Long scriptId, String content, ScriptVersion.Source source) {
        Script script = scriptRepository.findById(scriptId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "剧本不存在: " + scriptId));

        String next = content != null && !content.isBlank() ? content : script.getContent();
        if (next == null || next.isBlank()) {
            throw new BusinessException("EMPTY_SCRIPT", "剧本正文为空，无法保存版本");
        }

        // 传入正文代表用户在编辑态点保存版本：先落库，保证正文与最新版一致
        if (content != null && !content.isBlank() && !content.equals(script.getContent())) {
            script.setContent(content);
            script.setUpdatedAt(LocalDateTime.now());
            scriptRepository.save(script);
        }

        ScriptVersion latest = versionRepository.findFirstByScriptIdOrderByVersionNoDesc(scriptId).orElse(null);
        // 内容没有变化时不重复建版本
        if (latest != null && next.equals(latest.getContent())) {
            return detailView(latest, changesAgainstPrevious(scriptId, latest));
        }

        int versionNo = latest == null ? 1 : latest.getVersionNo() + 1;
        Diff diff = diff(latest == null ? null : latest.getContent(), next);

        ScriptVersion version = ScriptVersion.builder()
                .scriptId(scriptId)
                .projectId(script.getProjectId())
                .episodeId(script.getEpisodeId())
                .versionNo(versionNo)
                .title(script.getTitle())
                .content(next)
                .wordCount(wordCount(next))
                .source(source != null ? source : ScriptVersion.Source.MANUAL)
                .changeSummary(diff.summary())
                .createdAt(LocalDateTime.now())
                .build();
        version = versionRepository.save(version);
        log.info("剧本版本已保存：script={}, v{}, source={}, changes={}",
                scriptId, versionNo, version.getSource(), diff.changes().size());

        return detailView(version, diff.changes());
    }

    /**
     * 自动快照：AI 生成 / 导入 / 手动创建剧本后建立初始版本。
     */
    @Transactional
    public void snapshot(Script script, ScriptVersion.Source source) {
        if (script == null || script.getId() == null) return;
        try {
            createVersion(script.getId(), null, source);
        } catch (BusinessException e) {
            log.warn("跳过剧本版本快照：script={}, reason={}", script.getId(), e.getMessage());
        }
    }

    /**
     * 版本列表（含与上一版的差异条目，供下拉与版本信息弹窗直接使用）
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(Long scriptId) {
        requireScript(scriptId);
        List<ScriptVersion> versions = versionRepository.findByScriptIdOrderByVersionNoDesc(scriptId);
        List<Map<String, Object>> result = new ArrayList<>();
        for (int i = 0; i < versions.size(); i++) {
            ScriptVersion v = versions.get(i);
            ScriptVersion prev = i + 1 < versions.size() ? versions.get(i + 1) : null;
            result.add(listView(v, diff(prev == null ? null : prev.getContent(), v.getContent()).changes()));
        }
        return result;
    }

    /**
     * 版本详情（含正文快照与差异）
     */
    @Transactional(readOnly = true)
    public Map<String, Object> detail(Long scriptId, Long versionId) {
        requireScript(scriptId);
        ScriptVersion version = versionRepository.findByIdAndScriptId(versionId, scriptId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "剧本版本不存在: " + versionId));
        return detailView(version, changesAgainstPrevious(scriptId, version));
    }

    /**
     * 删除版本
     */
    @Transactional
    public void delete(Long scriptId, Long versionId) {
        requireScript(scriptId);
        ScriptVersion version = versionRepository.findByIdAndScriptId(versionId, scriptId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "剧本版本不存在: " + versionId));
        versionRepository.delete(version);
    }

    /**
     * 删除剧本时清理其全部版本
     */
    @Transactional
    public void deleteByScript(Long scriptId) {
        versionRepository.deleteByScriptId(scriptId);
    }

    private void requireScript(Long scriptId) {
        if (!scriptRepository.existsById(scriptId)) {
            throw new BusinessException("NOT_FOUND", "剧本不存在: " + scriptId);
        }
    }

    private List<Map<String, Object>> changesAgainstPrevious(Long scriptId, ScriptVersion version) {
        ScriptVersion prev = versionRepository.findByScriptIdOrderByVersionNoDesc(scriptId).stream()
                .filter(v -> v.getVersionNo() < version.getVersionNo())
                .findFirst()
                .orElse(null);
        return diff(prev == null ? null : prev.getContent(), version.getContent()).changes();
    }

    private Map<String, Object> listView(ScriptVersion v, List<Map<String, Object>> changes) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", v.getId());
        m.put("scriptId", v.getScriptId());
        m.put("episodeId", v.getEpisodeId());
        m.put("versionNo", v.getVersionNo());
        m.put("title", v.getTitle());
        m.put("wordCount", v.getWordCount());
        m.put("source", v.getSource().name());
        m.put("sourceLabel", sourceLabel(v.getSource()));
        m.put("createdAt", v.getCreatedAt());
        m.put("changeSummary", v.getChangeSummary());
        m.put("changes", changes);
        return m;
    }

    private Map<String, Object> detailView(ScriptVersion v, List<Map<String, Object>> changes) {
        Map<String, Object> m = new LinkedHashMap<>(listView(v, changes));
        m.put("content", v.getContent());
        return m;
    }

    private static String sourceLabel(ScriptVersion.Source source) {
        return switch (source) {
            case MANUAL -> "手动保存";
            case AGENT_CREATE -> "AI 生成";
            case AGENT_EDIT -> "AI 修改";
            case UPLOAD -> "文件导入";
        };
    }

    /* ============================ 差异计算 ============================ */

    private record Diff(List<Map<String, Object>> changes, String summary) {}

    private Diff diff(String before, String after) {
        String next = after == null ? "" : after;
        int nextWords = wordCount(next);
        List<String> nextLines = lines(next);

        if (before == null || before.isBlank()) {
            List<Map<String, Object>> changes = List.of(
                    change("剧本正文", "created", "", "全文 " + nextLines.size() + " 段 / " + fmt(nextWords) + " 字"));
            return new Diff(changes, "初始版本 · " + fmt(nextWords) + " 字");
        }

        int beforeWords = wordCount(before);
        List<String> beforeLines = lines(before);
        List<Map<String, Object>> changes = new ArrayList<>();
        if (beforeWords != nextWords) {
            changes.add(change("字数", "modified", fmt(beforeWords) + " 字", fmt(nextWords) + " 字"));
        }

        Set<String> beforeSet = new HashSet<>(beforeLines);
        Set<String> nextSet = new HashSet<>(nextLines);
        List<String> added = nextLines.stream().filter(l -> !beforeSet.contains(l)).toList();
        List<String> removed = beforeLines.stream().filter(l -> !nextSet.contains(l)).toList();
        if (!added.isEmpty()) {
            changes.add(change("新增内容", "added", "", preview(added) + "（共 " + added.size() + " 段）"));
        }
        if (!removed.isEmpty()) {
            changes.add(change("删除内容", "removed", preview(removed) + "（共 " + removed.size() + " 段）", ""));
        }
        if (added.isEmpty() && removed.isEmpty() && !before.equals(next)) {
            changes.add(change("剧本正文", "modified", preview(beforeLines), preview(nextLines)));
        }
        if (changes.isEmpty()) {
            changes.add(change("剧本正文", "modified", "内容顺序或空行调整", "内容顺序或空行调整"));
        }

        String summary = String.format("字数 %s → %s；新增 %d 段，删除 %d 段",
                fmt(beforeWords), fmt(nextWords), added.size(), removed.size());
        return new Diff(changes, summary);
    }

    private static Map<String, Object> change(String field, String type, String before, String after) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("field", field);
        m.put("type", type);
        m.put("before", before);
        m.put("after", after);
        return m;
    }

    private static List<String> lines(String content) {
        if (content == null || content.isBlank()) return List.of();
        return Arrays.stream(content.split("\\R"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    private static String preview(List<String> lines) {
        if (lines.isEmpty()) return "";
        int limit = Math.min(3, lines.size());
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < limit; i++) {
            if (i > 0) sb.append(" / ");
            String line = lines.get(i);
            sb.append(line.length() > 40 ? line.substring(0, 40) + "…" : line);
        }
        if (lines.size() > limit) sb.append(" …");
        return sb.toString();
    }

    /** 字数：去掉空白后的字符数 */
    private static int wordCount(String content) {
        if (content == null) return 0;
        return content.replaceAll("\\s", "").length();
    }

    private static String fmt(int n) {
        return String.format("%,d", n);
    }
}
