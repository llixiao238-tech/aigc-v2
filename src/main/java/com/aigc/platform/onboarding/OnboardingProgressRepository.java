package com.aigc.platform.onboarding;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface OnboardingProgressRepository extends JpaRepository<OnboardingProgress, Long> {

    List<OnboardingProgress> findByUserId(Long userId);

    Optional<OnboardingProgress> findByUserIdAndStepKey(Long userId, String stepKey);
}
