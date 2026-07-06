package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 剧本服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ScriptService {

    private final ScriptRepository scriptRepository;
    private final GenerationJobRepository jobRepository;
    private final ObjectMapper objectMapper;

    /**
     * 查询剧本列表
     */
    @Transactional(readOnly = true)
    public List<Script> getScripts(Long projectId, Script.Scope scope) {
        if (scope != null) {
            return scriptRepository.findByProjectIdAndScope(projectId, scope);
        }
        return scriptRepository.findByProjectId(projectId);
    }

    /**
     * 获取剧本详情
     */
    @Transactional(readOnly = true)
    public Script getScript(Long id) {
        return scriptRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "剧本不存在: " + id));
    }

    /**
     * 手动创建剧本
     */
    @Transactional
    public Script createManualScript(Long projectId, String content, Script.Scope scope, Long episodeId) {
        Script script = Script.builder()
                .projectId(projectId)
                .episodeId(episodeId)
                .scope(scope != null ? scope : Script.Scope.PROJECT)
                .content(content)
                .source(Script.Source.MANUAL)
                .build();
        return scriptRepository.save(script);
    }

    /**
     * 触发 AI 剧本化（创建 Job）
     */
    @Transactional
    public GenerationJob triggerAiScriptize(Long projectId, String prompt) {
        try {
            String input = objectMapper.writeValueAsString(
                    Map.of("projectId", projectId, "prompt", prompt != null ? prompt : ""));
            GenerationJob job = GenerationJob.builder()
                    .type(JobType.SCRIPTIZE)
                    .targetType("Project")
                    .targetId(projectId)
                    .status(JobStatus.PENDING)
                    .input(input)
                    .build();
            job = jobRepository.save(job);
            log.info("Scriptize job created for project {}", projectId);
            return job;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create scriptize job: " + e.getMessage(), e);
        }
    }

    /**
     * 触发 AI 续写（创建 Job）
     */
    @Transactional
    public GenerationJob triggerAiContinue(Long scriptId, String prompt) {
        // 校验剧本存在
        getScript(scriptId);
        try {
            String input = objectMapper.writeValueAsString(
                    Map.of("scriptId", scriptId, "prompt", prompt != null ? prompt : ""));
            GenerationJob job = GenerationJob.builder()
                    .type(JobType.CONTINUE_SCRIPT)
                    .targetType("Script")
                    .targetId(scriptId)
                    .status(JobStatus.PENDING)
                    .input(input)
                    .build();
            job = jobRepository.save(job);
            log.info("Continue script job created for script {}", scriptId);
            return job;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create continue script job: " + e.getMessage(), e);
        }
    }

    /**
     * 编辑剧本
     */
    @Transactional
    public Script updateScript(Long id, String content) {
        Script script = getScript(id);
        script.setContent(content);
        script.setUpdatedAt(LocalDateTime.now());
        return scriptRepository.save(script);
    }

    /**
     * 删除剧本
     */
    @Transactional
    public void deleteScript(Long id) {
        Script script = getScript(id);
        scriptRepository.delete(script);
    }
}
