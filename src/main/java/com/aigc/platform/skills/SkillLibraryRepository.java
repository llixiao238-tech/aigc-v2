package com.aigc.platform.skills;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SkillLibraryRepository extends JpaRepository<SkillLibraryItem, Long> {

    Optional<SkillLibraryItem> findByExternalId(String externalId);

    List<SkillLibraryItem> findByExternalIdIn(Collection<String> externalIds);

    List<SkillLibraryItem> findByOwnerIdOrderByUpdatedAtDesc(Long ownerId);

    long countByOwnerIdIsNull();

    /** 兼容旧版无租户参数调用：仅返回平台内置目录，避免跨租户泄漏 */
    @Query("""
            select s from SkillLibraryItem s
            where s.ownerId is null
              and (:q = '' or lower(s.name) like lower(concat('%', :q, '%'))
                   or lower(coalesce(s.description, '')) like lower(concat('%', :q, '%'))
                   or lower(coalesce(s.authorName, '')) like lower(concat('%', :q, '%')))
              and (:category = '' or s.categoryId = :category)
            """)
    Page<SkillLibraryItem> search(@Param("q") String q, @Param("category") String category, Pageable pageable);

    /** 多租户可见技能检索：scope = all | mine | catalog，type = '' | STYLE | WORKFLOW */
    @Query("""
            select s from SkillLibraryItem s
            where (
                (:scope = 'mine' and :userId is not null and s.ownerId = :userId)
                or (:scope = 'catalog' and s.ownerId is null)
                or (:scope = 'all' and (s.ownerId is null or (:userId is not null and s.ownerId = :userId)))
            )
              and (
                :skillType = ''
                or (:skillType = 'STYLE' and upper(coalesce(s.skillType, 'WORKFLOW')) = 'STYLE')
                or (:skillType = 'WORKFLOW' and upper(coalesce(s.skillType, 'WORKFLOW')) <> 'STYLE')
              )
              and (:category = '' or s.categoryId = :category)
              and (
                :q = ''
                or lower(s.name) like lower(concat('%', :q, '%'))
                or lower(coalesce(s.description, '')) like lower(concat('%', :q, '%'))
                or lower(coalesce(s.authorName, '')) like lower(concat('%', :q, '%'))
                or lower(coalesce(s.promptFragment, '')) like lower(concat('%', :q, '%'))
              )
            """)
    Page<SkillLibraryItem> searchVisible(
            @Param("userId") Long userId,
            @Param("scope") String scope,
            @Param("skillType") String skillType,
            @Param("category") String category,
            @Param("q") String q,
            Pageable pageable);

    /** 按 externalId 批量解析当前用户可见的技能（平台内置 + 本人私有） */
    @Query("""
            select s from SkillLibraryItem s
            where s.externalId in :externalIds
              and (s.ownerId is null or (:userId is not null and s.ownerId = :userId))
            """)
    List<SkillLibraryItem> findVisibleByExternalIdIn(
            @Param("userId") Long userId,
            @Param("externalIds") Collection<String> externalIds);

    /** 平台精选目录分类统计（仅 ownerId IS NULL，不混入用户私有技能） */
    @Query("""
            select s.categoryId, s.categoryName, count(s)
            from SkillLibraryItem s
            where s.ownerId is null
              and s.categoryId is not null and s.categoryId <> ''
            group by s.categoryId, s.categoryName
            """)
    List<Object[]> countByCategory();
}
