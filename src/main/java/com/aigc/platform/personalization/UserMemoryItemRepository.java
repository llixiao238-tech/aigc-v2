package com.aigc.platform.personalization;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserMemoryItemRepository extends JpaRepository<UserMemoryItem, Long> {

    List<UserMemoryItem> findByUserIdOrderByPinnedDescIdDesc(Long userId);

    List<UserMemoryItem> findByUserIdAndEnabledTrueOrderByPinnedDescIdDesc(Long userId);

    Optional<UserMemoryItem> findByIdAndUserId(Long id, Long userId);

    Optional<UserMemoryItem> findFirstByUserIdAndContent(Long userId, String content);

    long countByUserId(Long userId);

    long countByUserIdAndEnabledTrue(Long userId);
}
