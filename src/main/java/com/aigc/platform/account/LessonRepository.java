package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface LessonRepository extends JpaRepository<Lesson, Long> {

    List<Lesson> findByCourseIdOrderByLessonNoAsc(Long courseId);

    /** 课程列表统计：一次取回班级全部课程的课时 */
    List<Lesson> findByCourseIdIn(List<Long> courseIds);

    /** 学生端发放记录：课程集合内已发放课时按时间倒序 */
    List<Lesson> findByCourseIdInAndStatusOrderByDispatchedAtDesc(List<Long> courseIds, Lesson.Status status);

    long countByCourseIdAndStatus(Long courseId, Lesson.Status status);
}
