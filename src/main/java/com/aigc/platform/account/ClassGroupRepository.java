package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ClassGroupRepository extends JpaRepository<ClassGroup, Long> {

    List<ClassGroup> findByCreatedByOrderByCreatedAtDesc(Long createdBy);

    Optional<ClassGroup> findByName(String name);
}