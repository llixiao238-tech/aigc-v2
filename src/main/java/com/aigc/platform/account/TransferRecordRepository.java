package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TransferRecordRepository extends JpaRepository<TransferRecord, Long> {

    List<TransferRecord> findByClassIdOrderByCreatedAtDesc(Long classId);

    List<TransferRecord> findByClassIdAndTypeOrderByCreatedAtDesc(Long classId, TransferRecord.Type type);

    List<TransferRecord> findByClassIdInOrderByCreatedAtDesc(List<Long> classIds);

    List<TransferRecord> findAllByOrderByCreatedAtDesc();
}
