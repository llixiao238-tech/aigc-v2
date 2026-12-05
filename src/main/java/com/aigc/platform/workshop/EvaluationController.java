package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 剧本评估结果查询
 * 评估任务本身由 EVALUATE_SCRIPT 作业产出（后续接入模型），此处只负责读取与历史版本
 */
@RestController
@RequiredArgsConstructor
public class EvaluationController {

    private final ScriptEvaluationRepository scriptEvaluationRepository;
    private final ProjectAccessGuard guard;

    /** 最新一次评估结果（无记录时返回 204） */
    @GetMapping("/api/workshop/scripts/{scriptId}/evaluation")
    public ResponseEntity<ScriptEvaluation> latest(@PathVariable Long scriptId) {
        guard.checkScript(scriptId);
        return scriptEvaluationRepository.findFirstByScriptIdOrderByVersionDesc(scriptId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** 历史评估版本（按版本倒序） */
    @GetMapping("/api/workshop/scripts/{scriptId}/evaluations")
    public List<ScriptEvaluation> history(@PathVariable Long scriptId) {
        guard.checkScript(scriptId);
        return scriptEvaluationRepository.findByScriptIdOrderByVersionDesc(scriptId);
    }

    /** 单条评估明细 */
    @GetMapping("/api/workshop/evaluations/{id}")
    public ScriptEvaluation detail(@PathVariable Long id) {
        ScriptEvaluation evaluation = scriptEvaluationRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "评估记录不存在: " + id));
        guard.checkScript(evaluation.getScriptId());
        return evaluation;
    }
}
