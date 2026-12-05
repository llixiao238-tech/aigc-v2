package com.aigc.platform.shared.token;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;

public interface TokenRecordRepository extends JpaRepository<TokenRecord, Long> {

    /**
     * 按时间范围查询
     */
    Page<TokenRecord> findByOccurredAtBetweenOrderByOccurredAtDesc(
            LocalDateTime start, LocalDateTime end, Pageable pageable);

    /**
     * 按场景查询
     */
    Page<TokenRecord> findBySceneOrderByOccurredAtDesc(String scene, Pageable pageable);

    /**
     * 按时间范围 + 场景查询
     */
    Page<TokenRecord> findByOccurredAtBetweenAndSceneOrderByOccurredAtDesc(
            LocalDateTime start, LocalDateTime end, String scene, Pageable pageable);

    /**
     * 按时间范围求和总消耗
     */
    long countByOccurredAtBetween(LocalDateTime start, LocalDateTime end);

    /**
     * 按时间范围求和 Token（返回所有记录后求和，SQLite 不支持 SUM 聚合 JPA）
     */
    default long sumTokenCountByOccurredAtBetween(LocalDateTime start, LocalDateTime end) {
        return findByOccurredAtBetween(start, end).stream()
                .mapToLong(TokenRecord::getTokenCount)
                .sum();
    }

    /**
     * 按时间范围查询全部（用于求和）
     */
    List<TokenRecord> findByOccurredAtBetween(LocalDateTime start, LocalDateTime end);

    /**
     * 班级维度：按班级 + 时间范围查询（TokenRecorder 记账时写入 classId）
     */
    List<TokenRecord> findByClassIdAndOccurredAtBetween(Long classId, LocalDateTime start, LocalDateTime end);

    /**
     * 学生维度：按用户 + 时间范围查询
     */
    List<TokenRecord> findByUserIdAndOccurredAtBetween(Long userId, LocalDateTime start, LocalDateTime end);

    /**
     * 任务维度：按 jobId 集合批量取消耗记录（班级任务看板双轨消耗展示）
     */
    List<TokenRecord> findByJobIdIn(List<Long> jobIds);

    /**
     * 个人消耗明细：按用户 + 时间范围分页
     */
    Page<TokenRecord> findByUserIdAndOccurredAtBetweenOrderByOccurredAtDesc(
            Long userId, LocalDateTime start, LocalDateTime end, Pageable pageable);

    /**
     * 个人消耗明细：按用户 + 时间范围 + 场景分页
     */
    Page<TokenRecord> findByUserIdAndOccurredAtBetweenAndSceneOrderByOccurredAtDesc(
            Long userId, LocalDateTime start, LocalDateTime end, String scene, Pageable pageable);

    /**
     * 个人维度消耗求和（返回记录后内存求和，SQLite 不支持 SUM 聚合 JPA）
     */
    default long sumTokenCountByUserIdAndOccurredAtBetween(Long userId, LocalDateTime start, LocalDateTime end) {
        return findByUserIdAndOccurredAtBetween(userId, start, end).stream()
                .mapToLong(TokenRecord::getTokenCount)
                .sum();
    }
}
