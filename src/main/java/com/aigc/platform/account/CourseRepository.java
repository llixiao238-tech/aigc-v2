package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CourseRepository extends JpaRepository<Course, Long> {

    List<Course> findByClassIdOrderByIdAsc(Long classId);

    Optional<Course> findByClassIdAndName(Long classId, String name);
}
