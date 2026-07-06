package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 项目服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final SettingRepository settingRepository;
    private final GenerationJobRepository jobRepository;

    /**
     * 查询项目列表
     */
    @Transactional(readOnly = true)
    public List<Project> listProjects(String name) {
        if (name != null && !name.trim().isEmpty()) {
            return projectRepository.findByNameContainingIgnoreCase(name.trim());
        }
        return projectRepository.findAll();
    }

    /**
     * 获取项目详情
     */
    @Transactional(readOnly = true)
    public Project getProject(Long id) {
        return projectRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + id));
    }

    /**
     * 创建项目：保存基础文稿 → 创建 AI 解析 Job
     */
    @Transactional
    public Project createProject(String name, String baseText, Project.AspectRatio aspectRatio, Project.ShowType showType) {
        Project project = Project.builder()
                .name(name)
                .baseText(baseText)
                .aspectRatio(aspectRatio)
                .showType(showType)
                .status(Project.ProjectStatus.PARSING)
                .build();
        project = projectRepository.save(project);

        // 创建 AI 解析 Job
        GenerationJob job = GenerationJob.builder()
                .type(JobType.PARSE_PROJECT)
                .targetType("Project")
                .targetId(project.getId())
                .status(JobStatus.PENDING)
                .build();
        jobRepository.save(job);

        log.info("Project {} created, parse job enqueued", project.getId());
        return project;
    }

    /**
     * 编辑项目（总纲等）
     */
    @Transactional
    public Project updateProject(Long id, String name, String synopsis) {
        Project project = getProject(id);
        if (name != null) project.setName(name);
        if (synopsis != null) project.setSynopsis(synopsis);
        project.setUpdatedAt(java.time.LocalDateTime.now());
        return projectRepository.save(project);
    }

    /**
     * 确认项目入库（DRAFT → ACTIVE）
     */
    @Transactional
    public Project confirmProject(Long id) {
        Project project = getProject(id);
        if (project.getStatus() != Project.ProjectStatus.DRAFT) {
            throw new BusinessException("INVALID_STATE", "项目状态不允许确认，当前: " + project.getStatus());
        }
        project.setStatus(Project.ProjectStatus.ACTIVE);
        project.setUpdatedAt(java.time.LocalDateTime.now());
        return projectRepository.save(project);
    }

    /**
     * 删除项目（级联删除设定）
     */
    @Transactional
    public void deleteProject(Long id) {
        Project project = getProject(id);
        settingRepository.findByProjectId(id).forEach(settingRepository::delete);
        projectRepository.delete(project);
    }

    /**
     * 获取项目设定
     */
    @Transactional(readOnly = true)
    public List<Setting> getSettings(Long projectId, Setting.Category category) {
        if (category != null) {
            return settingRepository.findByProjectIdAndCategory(projectId, category);
        }
        return settingRepository.findByProjectId(projectId);
    }

    /**
     * 编辑设定
     */
    @Transactional
    public Setting updateSetting(Long settingId, String name, String description) {
        Setting setting = settingRepository.findById(settingId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "设定不存在: " + settingId));
        if (name != null) setting.setName(name);
        if (description != null) setting.setDescription(description);
        return settingRepository.save(setting);
    }

    /**
     * 删除设定
     */
    @Transactional
    public void deleteSetting(Long settingId) {
        settingRepository.deleteById(settingId);
    }

    /**
     * 查询项目相关的 Job
     */
    @Transactional(readOnly = true)
    public List<GenerationJob> getProjectJobs(Long projectId) {
        return jobRepository.findByTargetTypeAndTargetIdOrderByCreatedAtDesc("Project", projectId);
    }
}
