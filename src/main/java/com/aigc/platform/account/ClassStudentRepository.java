package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ClassStudentRepository extends JpaRepository<ClassStudent, Long> {

    List<ClassStudent> findByClassId(Long classId);

    List<ClassStudent> findByClassIdIn(List<Long> classIds);

    List<ClassStudent> findByStudentId(Long studentId);

    void deleteByClassIdAndStudentId(Long classId, Long studentId);

    boolean existsByClassIdAndStudentId(Long classId, Long studentId);
}