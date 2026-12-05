package com.aigc.platform.account;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SystemApiConfigLogRepository extends JpaRepository<SystemApiConfigLog, Long> {

    List<SystemApiConfigLog> findAllByOrderByCreatedAtDescIdDesc(Pageable pageable);

    List<SystemApiConfigLog> findBySlotOrderByCreatedAtDescIdDesc(String slot, Pageable pageable);
}
