package com.aigc.platform.skills;

import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/**
 * 技能库（渐进式披露）
 *
 * <ul>
 *   <li>第一层 GET /api/skills：卡片列表，只含简介与参考文件数量</li>
 *   <li>第二层 GET /api/skills/{id}：主文档 SKILL.md</li>
 *   <li>第三层 GET /api/skills/{id}/references/{refId}：参考文档正文，点开才加载</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/skills")
@RequiredArgsConstructor
public class SkillLibraryController {

    private final SkillLibraryRepository skillRepository;
    private final SkillReferenceRepository referenceRepository;

    @GetMapping
    public Map<String, Object> list(@RequestParam(defaultValue = "") String q,
                                    @RequestParam(defaultValue = "") String category,
                                    @RequestParam(defaultValue = "0") int page,
                                    @RequestParam(defaultValue = "24") int size) {
        int safeSize = Math.min(Math.max(size, 1), 60);
        Page<SkillLibraryItem> result = skillRepository.search(q.trim(), category.trim(),
                PageRequest.of(Math.max(page, 0), safeSize, Sort.by(Sort.Direction.DESC, "id")));
        List<Map<String, Object>> items = result.getContent().stream().map(s -> Map.<String, Object>of(
                "id", s.getId(),
                "name", s.getName(),
                "description", nullToEmpty(s.getDescription()),
                "categoryId", nullToEmpty(s.getCategoryId()),
                "categoryName", nullToEmpty(s.getCategoryName()),
                "authorName", nullToEmpty(s.getAuthorName()),
                "inputHint", nullToEmpty(s.getInputHint()),
                "coverUrl", nullToEmpty(s.getCoverUrl()),
                "refCount", s.getRefCount() == null ? 0 : s.getRefCount(),
                "tokenEstimate", s.getTokenEstimate() == null ? 0 : s.getTokenEstimate()
        )).toList();
        return Map.of("items", items, "total", result.getTotalElements(),
                "page", result.getNumber(), "size", result.getSize());
    }

    @GetMapping("/categories")
    public List<Map<String, Object>> categories() {
        return skillRepository.countByCategory().stream()
                .map(row -> Map.<String, Object>of(
                        "id", row[0],
                        "name", row[1] == null ? "" : row[1],
                        "count", row[2]))
                .sorted((a, b) -> Long.compare((Long) b.get("count"), (Long) a.get("count")))
                .toList();
    }

    @GetMapping("/{id}")
    public Map<String, Object> detail(@PathVariable Long id) {
        SkillLibraryItem s = skillRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "技能不存在"));
        return Map.ofEntries(
                Map.entry("id", s.getId()),
                Map.entry("name", s.getName()),
                Map.entry("description", nullToEmpty(s.getDescription())),
                Map.entry("categoryName", nullToEmpty(s.getCategoryName())),
                Map.entry("authorName", nullToEmpty(s.getAuthorName())),
                Map.entry("authorAvatar", nullToEmpty(s.getAuthorAvatar())),
                Map.entry("inputHint", nullToEmpty(s.getInputHint())),
                Map.entry("coverUrl", nullToEmpty(s.getCoverUrl())),
                Map.entry("modelTags", nullToEmpty(s.getModelTags())),
                Map.entry("contentMd", nullToEmpty(s.getContentMd())),
                Map.entry("refCount", s.getRefCount() == null ? 0 : s.getRefCount()),
                Map.entry("tokenEstimate", s.getTokenEstimate() == null ? 0 : s.getTokenEstimate()),
                Map.entry("sourceUrl", nullToEmpty(s.getSourceUrl()))
        );
    }

    @GetMapping("/{id}/references")
    public List<Map<String, Object>> references(@PathVariable Long id) {
        SkillLibraryItem s = skillRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "技能不存在"));
        return referenceRepository.findBySkillExternalIdOrderBySortOrderAsc(s.getExternalId()).stream()
                .map(r -> Map.<String, Object>of(
                        "id", r.getId(),
                        "name", r.getName(),
                        "tokenEstimate", r.getTokenEstimate() == null ? 0 : r.getTokenEstimate(),
                        "loaded", Boolean.TRUE.equals(r.getLoaded())))
                .toList();
    }

    @GetMapping("/{id}/references/{refId}")
    public Map<String, Object> referenceContent(@PathVariable Long id, @PathVariable Long refId) {
        SkillLibraryItem s = skillRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "技能不存在"));
        SkillReferenceItem r = referenceRepository.findById(refId)
                .filter(item -> item.getSkillExternalId().equals(s.getExternalId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "参考文档不存在"));
        return Map.of(
                "id", r.getId(),
                "name", r.getName(),
                "loaded", Boolean.TRUE.equals(r.getLoaded()),
                "contentMd", nullToEmpty(r.getContentMd()));
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }
}
