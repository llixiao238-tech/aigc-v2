package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SystemApiConfigRepository extends JpaRepository<SystemApiConfig, Long> {

    Optional<SystemApiConfig> findBySlot(String slot);
}
