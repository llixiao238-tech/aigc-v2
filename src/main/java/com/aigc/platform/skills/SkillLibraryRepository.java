package com.aigc.platform.skills;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface SkillLibraryRepository extends JpaRepository<SkillLibraryItem, Long> {

    Optional<SkillLibraryItem> findByExternalId(String externalId);

    List<SkillLibraryItem> findByExternalIdIn(List<String> externalIds);

    @Query("""
            select s from SkillLibraryItem s
            where (:q = '' or lower(s.name) like lower(concat('%', :q, '%'))
                   or lower(s.description) like lower(concat('%', :q, '%'))
                   or lower(s.authorName) like lower(concat('%', :q, '%')))
              and (:category = '' or s.categoryId = :category)
            """)
    Page<SkillLibraryItem> search(@Param("q") String q, @Param("category") String category, Pageable pageable);

    @Query("""
            select s.categoryId, s.categoryName, count(s)
            from SkillLibraryItem s
            where s.categoryId is not null and s.categoryId <> ''
            group by s.categoryId, s.categoryName
            """)
    List<Object[]> countByCategory();
}
