package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * 画布历史版本 Repository
 */
public interface CanvasVersionRepository extends JpaRepository<CanvasVersion, Long> {

    List<CanvasVersion> findTop30ByCanvasKeyOrderByIdDesc(String canvasKey);

    List<CanvasVersion> findByCanvasKeyOrderByIdAsc(String canvasKey);

    Optional<CanvasVersion> findFirstByCanvasKeyOrderByIdDesc(String canvasKey);
}
