package com.aigc.platform.account;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;

public interface VisitLogRepository extends JpaRepository<VisitLog, Long> {
    List<VisitLog> findByCreatedAtGreaterThanEqualOrderByCreatedAtDesc(LocalDateTime start, Pageable pageable);

    List<VisitLog> findAllByOrderByCreatedAtDesc(Pageable pageable);

    List<VisitLog> findByCreatedAtGreaterThanEqual(LocalDateTime start);
}
