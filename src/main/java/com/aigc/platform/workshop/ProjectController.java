package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 项目控制器
 */
@RestController
@RequestMapping("/api/workshop/projects")
@RequiredArgsConstructor
public class ProjectController {

    private final ProjectService projectService;

    /**
     * 项目列表
     */
    @GetMapping
    public List<Project> listProjects(@RequestParam(required = false) String name) {
        return projectService.listProjects(name);
    }

    /**
     * 项目详情
     */
    @GetMapping("/{id}")
    public Project getProject(@PathVariable Long id) {
        return projectService.getProject(id);
    }

    /**
     * 创建项目（触发 AI 解析）
     */
    @PostMapping
    public Project createProject(@RequestBody CreateProjectRequest request) {
        return projectService.createProject(
                request.getName(),
                request.getBaseText(),
                request.getAspectRatio(),
                request.getShowType());
    }

    /**
     * 编辑项目
     */
    @PutMapping("/{id}")
    public Project updateProject(@PathVariable Long id, @RequestBody UpdateProjectRequest request) {
        return projectService.updateProject(id, request.getName(), request.getSynopsis());
    }

    /**
     * 确认项目入库
     */
    @PutMapping("/{id}/confirm")
    public Project confirmProject(@PathVariable Long id) {
        return projectService.confirmProject(id);
    }

    /**
     * 删除项目
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteProject(@PathVariable Long id) {
        projectService.deleteProject(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * 获取项目设定
     */
    @GetMapping("/{id}/settings")
    public List<Setting> getSettings(
            @PathVariable Long id,
            @RequestParam(required = false) Setting.Category category) {
        return projectService.getSettings(id, category);
    }

    /**
     * 编辑设定
     */
    @PutMapping("/settings/{settingId}")
    public Setting updateSetting(@PathVariable Long settingId, @RequestBody UpdateSettingRequest request) {
        return projectService.updateSetting(settingId, request.getName(), request.getDescription());
    }

    /**
     * 删除设定
     */
    @DeleteMapping("/settings/{settingId}")
    public ResponseEntity<Void> deleteSetting(@PathVariable Long settingId) {
        projectService.deleteSetting(settingId);
        return ResponseEntity.noContent().build();
    }

    /**
     * 查询项目相关的 Job 状态
     */
    @GetMapping("/{id}/jobs")
    public List<GenerationJob> getProjectJobs(@PathVariable Long id) {
        return projectService.getProjectJobs(id);
    }

    // --- DTO ---

    public static class CreateProjectRequest {
        private String name;
        private String baseText;
        private Project.AspectRatio aspectRatio;
        private Project.ShowType showType;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getBaseText() { return baseText; }
        public void setBaseText(String baseText) { this.baseText = baseText; }
        public Project.AspectRatio getAspectRatio() { return aspectRatio; }
        public void setAspectRatio(Project.AspectRatio aspectRatio) { this.aspectRatio = aspectRatio; }
        public Project.ShowType getShowType() { return showType; }
        public void setShowType(Project.ShowType showType) { this.showType = showType; }
    }

    public static class UpdateProjectRequest {
        private String name;
        private String synopsis;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getSynopsis() { return synopsis; }
        public void setSynopsis(String synopsis) { this.synopsis = synopsis; }
    }

    public static class UpdateSettingRequest {
        private String name;
        private String description;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
    }
}
