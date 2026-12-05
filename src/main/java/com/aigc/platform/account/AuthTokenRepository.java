package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Optional;

/**
 * 登录令牌仓储
 */
public interface AuthTokenRepository extends JpaRepository<AuthToken, Long> {

    Optional<AuthToken> findByToken(String token);

    @Modifying
    @Transactional
    @Query("delete from AuthToken t where t.token = :token")
    int deleteToken(@Param("token") String token);

    @Modifying
    @Transactional
    @Query("delete from AuthToken t where t.expiresAt < :time")
    int deleteExpired(@Param("time") LocalDateTime time);

    @Modifying
    @Transactional
    @Query("delete from AuthToken t where t.userId = :userId")
    int deleteByUser(@Param("userId") Long userId);
}
