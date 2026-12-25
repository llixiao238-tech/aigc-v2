package com.aigc.platform.skills;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

/**
 * 统一技能库控制器（平台精选只读 + 个人技能 CRUD / Fork / 默认启用 / 参考图绑定）
 *
 * <ul>
 *   <li>第一层 GET /api/skills：按 scope=all|mine|catalog 与 type=STYLE|WORKFLOW 检索卡片列表</li>
 *   <li>快捷检索 GET /api/skills/quick-search：供 FlowToolComposer `/` 按默认启用与个人优先排序</li>
 *   <li>第二层 GET /api/skills/{id}：主文档 SKILL.md 与风格配方详情</li>
 *   <li>第三层 GET /api/skills/{id}/references/{refId}：参考文档正文，点开才加载</li>
 *   <li>个人写作：POST ""、PUT /{id}、PATCH /{id}/default-active、POST /{id}/fork、DELETE /{id}、POST /upload-ref</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/skills")
@RequiredArgsConstructor
public class SkillLibraryController {

    private final SkillLibraryService skillService;

    @GetMapping
    public Map<String, Object> list(
            @RequestParam(defaultValue = "all") String scope,
            @RequestParam(defaultValue = "") String type,
            @RequestParam(defaultValue = "") String skillType,
            @RequestParam(defaultValue = "") String category,
            @RequestParam(defaultValue = "") String categoryId,
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "false") boolean defaultOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "24") int size) {
        String effectiveType = !skillType.isBlank() ? skillType : type;
        String effectiveCat = !categoryId.isBlank() ? categoryId : category;
        return skillService.list(scope, effectiveType, effectiveCat, q, defaultOnly, page, size);
    }

    @GetMapping("/categories")
    public List<Map<String, Object>> categories() {
        return skillService.categories();
    }

    @GetMapping("/quick-search")
    public Map<String, Object> quickSearch(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "") String types,
            @RequestParam(defaultValue = "") String category,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return skillService.quickSearch(q, types, category, page, size);
    }

    @GetMapping("/{id}")
    public Map<String, Object> detail(@PathVariable Long id) {
        return skillService.detail(id);
    }

    @GetMapping("/{id}/references")
    public List<Map<String, Object>> references(@PathVariable Long id) {
        return skillService.references(id);
    }

    @GetMapping("/{id}/references/{refId}")
    public Map<String, Object> referenceContent(@PathVariable Long id, @PathVariable Long refId) {
        return skillService.referenceContent(id, refId);
    }

    @PostMapping
    public Map<String, Object> create(@RequestBody SkillLibraryService.UpsertSkillRequest body) {
        return skillService.create(body);
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(@PathVariable Long id,
                                      @RequestBody SkillLibraryService.UpsertSkillRequest body) {
        return skillService.update(id, body);
    }

    @PatchMapping("/{id}/default-active")
    public Map<String, Object> toggleDefaultActive(
            @PathVariable Long id,
            @RequestBody SkillLibraryService.ToggleDefaultActiveRequest body) {
        boolean active = body != null && body.resolvedActive();
        return skillService.toggleDefaultActive(id, active);
    }

    @PostMapping("/{id}/fork")
    public Map<String, Object> fork(
            @PathVariable Long id,
            @RequestBody(required = false) SkillLibraryService.ForkSkillRequest body) {
        return skillService.fork(id, body != null ? body.getName() : null);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        skillService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/upload-ref")
    public Map<String, Object> uploadRefImage(@RequestParam("file") MultipartFile file) {
        return skillService.uploadRefImage(file);
    }
}
