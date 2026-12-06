package com.aigc.platform.agent;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AgentSessionRepository extends JpaRepository<AgentSession, Long> {

    List<AgentSession> findByProjectIdOrderByUpdatedAtDescIdDesc(Long projectId);

    Optional<AgentSession> findByIdAndProjectId(Long id, Long projectId);

    Optional<AgentSession> findFirstByProjectIdAndSessionKindOrderByIdAsc(Long projectId, String sessionKind);
}
