package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface SkillRepository extends JpaRepository<Skill, Long> {

    /** 当前用户可见的技能：平台预置 + 本人创建，按排序号升序 */
    @Query("select s from Skill s where s.enabled = true and (s.isSystem = true or s.ownerId = :ownerId) "
            + "order by s.sortOrder asc, s.id asc")
    List<Skill> findVisible(@Param("ownerId") Long ownerId);

    long countByIsSystemTrue();
}
