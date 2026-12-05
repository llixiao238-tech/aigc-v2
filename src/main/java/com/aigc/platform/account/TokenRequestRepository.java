package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TokenRequestRepository extends JpaRepository<TokenRequest, Long> {

    List<TokenRequest> findByUserIdOrderByCreatedAtDesc(Long userId);

    List<TokenRequest> findByStatusOrderByCreatedAtDesc(TokenRequest.Status status);

    List<TokenRequest> findAllByOrderByCreatedAtDesc();
}
