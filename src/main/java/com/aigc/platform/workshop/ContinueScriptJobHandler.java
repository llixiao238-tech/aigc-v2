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

import java.time.LocalDateTime;

/**
 * AI 续写剧本任务执行器
 * 基于已有剧本内容 + 续写提示词生成后续内容，追加到原剧本
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ContinueScriptJobHandler implements JobHandler {

    private final ScriptRepository scriptRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;
    private final ScriptVersionService scriptVersionService;

    @Override
    public JobType getJobType() {
        return JobType.CONTINUE_SCRIPT;
    }

    @Override
    // 注意：此处故意不加事务注解 —— 模型调用耗时可达数分钟，
    // 事务包裹会把 HTTP 调用关进同一个 SQLite 写事务：先读表固定 WAL 快照，
    // 期间其他任务提交写入后，本事务再写就会抛 SQLITE_BUSY_SNAPSHOT（busy_timeout 不生效），
    // 导致「模型已成功、扣费与落库却整体回滚」。落库依赖各自 Repository 的独立短事务。
    public String execute(GenerationJob job) {
        try {
            // 从 job.input 解析参数
            JsonNode input = objectMapper.readTree(job.getInput());
            Long scriptId = input.get("scriptId").asLong();
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";

            Script script = scriptRepository.findById(scriptId)
                    .orElseThrow(() -> new IllegalStateException("Script not found: " + scriptId));

            // 拼接已有内容 + 续写提示词
            String fullPrompt = script.getContent() + "\n\n续写要求：" + prompt;

            // 调用文本模型续写
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.TEXT)
                    .prompt(fullPrompt)
                    .scene("CONTINUE_SCRIPT")
                    .jobId(job.getId())
                    .build();

            var response = adapter.invoke(request);
            String continuation = response.getContent();

            // 追加到原剧本内容，标记来源为 AI 续写
            script.setContent(script.getContent() + "\n\n" + continuation);
            script.setSource(Script.Source.AI_CONTINUE);
            script.setUpdatedAt(LocalDateTime.now());
            scriptRepository.save(script);
            // AI 续写结果作为新版本
            scriptVersionService.snapshot(script, ScriptVersion.Source.AGENT_EDIT);

            log.info("Script {} continued", scriptId);
            return continuation;

        } catch (Exception e) {
            throw new RuntimeException("Failed to execute continue script: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 续写给 2 分钟
    }
}
