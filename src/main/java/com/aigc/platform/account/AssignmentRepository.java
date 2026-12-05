package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AssignmentRepository extends JpaRepository<Assignment, Long> {

    List<Assignment> findByClassIdOrderByIdDesc(Long classId);

    List<Assignment> findByClassIdAndCourseId(Long classId, Long courseId);
}
