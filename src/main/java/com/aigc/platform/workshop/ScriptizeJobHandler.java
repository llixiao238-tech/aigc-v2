package com.aigc.platform.workshop;

import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * AI 剧本化任务执行器
 * 根据提示词调用文本模型生成项目级剧本
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ScriptizeJobHandler implements JobHandler {

    private final ScriptRepository scriptRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.SCRIPTIZE;
    }

    @Override
    @Transactional
    public String execute(GenerationJob job) {
        try {
            // 从 job.input 解析参数
            JsonNode input = objectMapper.readTree(job.getInput());
            Long projectId = input.get("projectId").asLong();
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";

            // 调用文本模型生成剧本
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.TEXT)
                    .prompt(prompt)
                    .scene("SCRIPTIZE")
                    .jobId(job.getId())
                    .build();

            var response = adapter.invoke(request);
            String content = response.getContent();

            // 输出存入 Script 实体
            Script script = Script.builder()
                    .projectId(projectId)
                    .scope(Script.Scope.PROJECT)
                    .content(content)
                    .source(Script.Source.AI_SCRIPTIZE)
                    .build();
            scriptRepository.save(script);

            log.info("Script generated for project {}", projectId);
            return content;

        } catch (Exception e) {
            throw new RuntimeException("Failed to execute scriptize: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 剧本化给 2 分钟
    }
}
