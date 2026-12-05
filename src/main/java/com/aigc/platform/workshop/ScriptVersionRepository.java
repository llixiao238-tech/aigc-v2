package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ScriptVersionRepository extends JpaRepository<ScriptVersion, Long> {

    List<ScriptVersion> findByScriptIdOrderByVersionNoDesc(Long scriptId);

    Optional<ScriptVersion> findFirstByScriptIdOrderByVersionNoDesc(Long scriptId);

    Optional<ScriptVersion> findByIdAndScriptId(Long id, Long scriptId);

    void deleteByScriptId(Long scriptId);
}
