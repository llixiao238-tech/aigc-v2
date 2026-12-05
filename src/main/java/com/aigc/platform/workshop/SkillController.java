package com.aigc.platform.workshop;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 技能库控制器（全局用户级：平台预置只读 + 用户自建/复制）
 */
@RestController
@RequestMapping("/api/workshop/skills")
@RequiredArgsConstructor
public class SkillController {

    private final SkillService skillService;

    /** 技能列表（可按类别与生成类型过滤） */
    @GetMapping
    public List<Skill> list(
            @RequestParam(required = false) Skill.Category category,
            @RequestParam(required = false) String appliesTo) {
        return skillService.list(category, appliesTo);
    }

    @PostMapping
    public Skill create(@RequestBody Map<String, Object> body) {
        return skillService.create(body);
    }

    @PutMapping("/{id}")
    public Skill update(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        return skillService.update(id, body);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        skillService.delete(id);
        return ResponseEntity.noContent().build();
    }

    /** 复制为我的 */
    @PostMapping("/{id}/copy")
    public Skill copy(@PathVariable Long id) {
        return skillService.copy(id);
    }
}
