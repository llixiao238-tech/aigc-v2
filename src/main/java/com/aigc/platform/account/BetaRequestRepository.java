package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface BetaRequestRepository extends JpaRepository<BetaRequest, Long> {
    List<BetaRequest> findAllByOrderByCreatedAtDesc();

    long countByStatus(BetaRequest.Status status);
}
