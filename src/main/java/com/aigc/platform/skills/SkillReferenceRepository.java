package com.aigc.platform.skills;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SkillReferenceRepository extends JpaRepository<SkillReferenceItem, Long> {

    List<SkillReferenceItem> findBySkillExternalIdOrderBySortOrderAsc(String skillExternalId);

    Optional<SkillReferenceItem> findBySkillExternalIdAndName(String skillExternalId, String name);

    void deleteBySkillExternalId(String skillExternalId);
}
