package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface VoiceProfileRepository extends JpaRepository<VoiceProfile, Long> {

    List<VoiceProfile> findByProjectId(Long projectId);

    Optional<VoiceProfile> findFirstBySettingId(Long settingId);
}
