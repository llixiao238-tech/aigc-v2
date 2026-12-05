package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;

public interface TempTokenRepository extends JpaRepository<TempToken, Long> {

    List<TempToken> findByUserIdAndStatus(Long userId, TempToken.Status status);

    List<TempToken> findByStatusAndExpiresAtBefore(TempToken.Status status, LocalDateTime now);

    List<TempToken> findByClassIdAndStatus(Long classId, TempToken.Status status);

    /** 统计班级内所有活跃临时 Token 总额度 */
    Long countByClassIdAndStatus(Long classId, TempToken.Status status);
}