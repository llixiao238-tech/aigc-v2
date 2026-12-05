package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ScriptEvaluationRepository extends JpaRepository<ScriptEvaluation, Long> {

    List<ScriptEvaluation> findByScriptIdOrderByVersionDesc(Long scriptId);

    Optional<ScriptEvaluation> findFirstByScriptIdOrderByVersionDesc(Long scriptId);
}
