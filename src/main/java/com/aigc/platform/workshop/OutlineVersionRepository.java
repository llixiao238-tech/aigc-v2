package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface OutlineVersionRepository extends JpaRepository<OutlineVersion, Long> {

    List<OutlineVersion> findByProjectIdOrderByVersionNoDesc(Long projectId);

    Optional<OutlineVersion> findFirstByProjectIdOrderByVersionNoDesc(Long projectId);

    Optional<OutlineVersion> findByIdAndProjectId(Long id, Long projectId);
}
