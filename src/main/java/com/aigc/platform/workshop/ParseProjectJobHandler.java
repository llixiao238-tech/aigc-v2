package com.aigc.platform.workshop;

import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

/**
 * 项目 AI 解析任务执行器
 * 基础文稿 → 总纲 + 四类设定
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ParseProjectJobHandler implements JobHandler {

    private final ProjectRepository projectRepository;
    private final SettingRepository settingRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.PARSE_PROJECT;
    }

    @Override
    @Transactional
    public String execute(GenerationJob job) {
        Long projectId = job.getTargetId();
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new IllegalStateException("Project not found: " + projectId));

        // 调用文本模型解析
        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(project.getBaseText())
                .scene("PARSE_PROJECT")
                .jobId(job.getId())
                .build();

        var response = adapter.invoke(request);
        String content = response.getContent();

        try {
            // 解析 AI 返回的 JSON
            JsonNode root = objectMapper.readTree(content);

            // 写总纲
            JsonNode synopsisNode = root.get("synopsis");
            if (synopsisNode != null) {
                project.setSynopsis(objectMapper.writeValueAsString(synopsisNode));
            }

            // 写设定
            JsonNode settingsNode = root.get("settings");
            List<Setting> settings = new ArrayList<>();
            if (settingsNode != null && settingsNode.isArray()) {
                for (JsonNode sNode : settingsNode) {
                    Setting setting = Setting.builder()
                            .projectId(projectId)
                            .category(parseCategory(sNode.get("category").asText()))
                            .name(sNode.get("name").asText())
                            .description(sNode.has("description") ? sNode.get("description").asText() : "")
                            .build();
                    settings.add(setting);
                }
                settingRepository.saveAll(settings);
            }

            // 项目转为 DRAFT 状态
            project.setStatus(Project.ProjectStatus.DRAFT);
            projectRepository.save(project);

            log.info("Project {} parsed: {} settings generated", projectId, settings.size());
            return content;

        } catch (Exception e) {
            throw new RuntimeException("Failed to parse AI response: " + e.getMessage(), e);
        }
    }

    private Setting.Category parseCategory(String category) {
        return switch (category.toUpperCase()) {
            case "ROLE" -> Setting.Category.ROLE;
            case "SCENE" -> Setting.Category.SCENE;
            case "PROP" -> Setting.Category.PROP;
            default -> Setting.Category.OTHER;
        };
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 项目解析给 2 分钟
    }
}
