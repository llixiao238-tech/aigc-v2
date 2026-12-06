package com.aigc.platform.agent;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AgentRunRepository extends JpaRepository<AgentRun, Long> {

    Optional<AgentRun> findFirstBySessionIdOrderByIdDesc(Long sessionId);

    List<AgentRun> findByStatusIn(Collection<AgentRun.Status> statuses);

    List<AgentRun> findBySessionIdAndStatusIn(Long sessionId, Collection<AgentRun.Status> statuses);

    void deleteBySessionId(Long sessionId);
}
