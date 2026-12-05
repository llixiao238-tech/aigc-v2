package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface UserPoseRepository extends JpaRepository<UserPose, Long> {

    List<UserPose> findByUserIdOrderByCreatedAtDesc(Long userId);
}
