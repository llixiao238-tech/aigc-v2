package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 课程服务
 * 课程属于单个班级（班级私有），每门课程有独立课时表与课时编号
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CourseService {

    private final CourseRepository courseRepository;
    private final LessonRepository lessonRepository;
    private final ClassGroupService classGroupService;

    /**
     * 课程 + 课时统计（课程列表用）
     */
    @Data
    public static class CourseWithStats {
        private Long id;
        private Long classId;
        private String name;
        private String description;
        private Long createdBy;
        private Long lessonCount;
        private Long dispatchedCount;
        private LocalDateTime createdAt;
        private LocalDateTime updatedAt;
    }

    @Transactional
    public Course createCourse(Long classId, String name, String description, UserAccount operator) {
        classGroupService.requireClassAccess(classId, operator);
        if (name == null || name.trim().isEmpty()) {
            throw new BusinessException("INVALID", "课程名称不能为空");
        }
        String courseName = name.trim();
        if (courseRepository.findByClassIdAndName(classId, courseName).isPresent()) {
            throw new BusinessException("DUPLICATE", "该课程名称已存在");
        }
        LocalDateTime now = LocalDateTime.now();
        Course course = Course.builder()
                .classId(classId)
                .name(courseName)
                .description(description == null ? null : description.trim().isEmpty() ? null : description.trim())
                .createdBy(operator.getId())
                .createdAt(now)
                .updatedAt(now)
                .build();
        Course saved = courseRepository.save(course);
        log.info("Course {} '{}' created for class {} by {}",
                saved.getId(), courseName, classId, operator.getId());
        return saved;
    }

    /**
     * 课程列表（含课时统计：总课时数 / 已发放数）
     */
    @Transactional(readOnly = true)
    public List<CourseWithStats> listCourses(Long classId, UserAccount operator) {
        classGroupService.requireClassAccess(classId, operator);
        List<Course> courses = courseRepository.findByClassIdOrderByIdAsc(classId);
        if (courses.isEmpty()) {
            return List.of();
        }
        List<Long> courseIds = courses.stream().map(Course::getId).toList();
        Map<Long, List<Lesson>> byCourse = lessonRepository.findByCourseIdIn(courseIds).stream()
                .collect(Collectors.groupingBy(Lesson::getCourseId));
        return courses.stream().map(course -> {
            CourseWithStats dto = new CourseWithStats();
            dto.setId(course.getId());
            dto.setClassId(course.getClassId());
            dto.setName(course.getName());
            dto.setDescription(course.getDescription());
            dto.setCreatedBy(course.getCreatedBy());
            dto.setCreatedAt(course.getCreatedAt());
            dto.setUpdatedAt(course.getUpdatedAt());
            List<Lesson> lessons = byCourse.getOrDefault(course.getId(), List.of());
            dto.setLessonCount((long) lessons.size());
            dto.setDispatchedCount(lessons.stream().filter(l -> l.getStatus() == Lesson.Status.DISPATCHED).count());
            return dto;
        }).toList();
    }

    @Transactional
    public Course updateCourse(Long courseId, String name, String description, UserAccount operator) {
        Course course = requireCourseAccess(courseId, operator);
        if (name != null && !name.isBlank()) {
            String courseName = name.trim();
            courseRepository.findByClassIdAndName(course.getClassId(), courseName).ifPresent(other -> {
                if (!other.getId().equals(courseId)) {
                    throw new BusinessException("DUPLICATE", "该课程名称已存在");
                }
            });
            course.setName(courseName);
        }
        if (description != null) {
            course.setDescription(description.trim().isEmpty() ? null : description.trim());
        }
        course.setUpdatedAt(LocalDateTime.now());
        return courseRepository.save(course);
    }

    /**
     * 删除课程：含已发放课时（教学历史）不可删；
     * 仅含待发放课时则连带删除待发放课时；空课程直接删
     */
    @Transactional
    public void deleteCourse(Long courseId, UserAccount operator) {
        Course course = requireCourseAccess(courseId, operator);
        long dispatched = lessonRepository.findByCourseIdOrderByLessonNoAsc(courseId).stream()
                .filter(l -> l.getStatus() != Lesson.Status.PLANNED)
                .count();
        if (dispatched > 0) {
            throw new BusinessException("COURSE_HAS_HISTORY",
                    "课程含 " + dispatched + " 节已发放课时，需保留教学历史，不可删除");
        }
        List<Lesson> lessons = lessonRepository.findByCourseIdOrderByLessonNoAsc(courseId);
        lessonRepository.deleteAll(lessons);
        courseRepository.delete(course);
        log.info("Course {} '{}' deleted (with {} planned lessons) by {}",
                courseId, course.getName(), lessons.size(), operator.getId());
    }

    public Course requireCourseAccess(Long courseId, UserAccount operator) {
        Course course = courseRepository.findById(courseId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "课程不存在"));
        classGroupService.requireClassAccess(course.getClassId(), operator);
        return course;
    }
}
