package com.aigc.platform.personalization;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UserPersonalizationProfileRepository extends JpaRepository<UserPersonalizationProfile, Long> {

    Optional<UserPersonalizationProfile> findByUserId(Long userId);
}
