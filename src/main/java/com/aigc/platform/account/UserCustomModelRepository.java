package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserCustomModelRepository extends JpaRepository<UserCustomModel, Long> {

    List<UserCustomModel> findByUserIdOrderByIdAsc(Long userId);

    Optional<UserCustomModel> findByUserIdAndModelId(Long userId, String modelId);

    Optional<UserCustomModel> findByIdAndUserId(Long id, Long userId);

    void deleteByUserIdAndModelId(Long userId, String modelId);
}