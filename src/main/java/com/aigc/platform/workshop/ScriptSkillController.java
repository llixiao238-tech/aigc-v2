package com.aigc.platform.workshop;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 剧本创作技能控制器（平台预置只读 + 用户自定义工作流节点）
 */
@RestController
@RequestMapping("/api/workshop/script-skills")
@RequiredArgsConstructor
public class ScriptSkillController {

    private final ScriptSkillService scriptSkillService;

    @GetMapping
    public List<ScriptSkill> list() {
        return scriptSkillService.list();
    }

    @PostMapping
    public ScriptSkill create(@RequestBody Map<String, Object> body) {
        return scriptSkillService.create(body);
    }

    @PutMapping("/{id}")
    public ScriptSkill update(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        return scriptSkillService.update(id, body);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        scriptSkillService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
