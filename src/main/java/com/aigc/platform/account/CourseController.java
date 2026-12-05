package com.aigc.platform.account;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

/**
 * 课程管理控制器
 * 课程属于单个班级：教师在自己班级下建课程，每门课程独立排课时表
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class CourseController {

    private final CourseService courseService;
    private final RoleGuard roleGuard;

    /**
     * 创建课程
     */
    @PostMapping("/classes/{classId}/courses")
    public Course createCourse(@PathVariable Long classId, @RequestBody CourseRequest body,
                               HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return courseService.createCourse(classId, body.getName(), body.getDescription(), operator);
    }

    /**
     * 课程列表（含课时统计）
     */
    @GetMapping("/classes/{classId}/courses")
    public List<CourseService.CourseWithStats> listCourses(@PathVariable Long classId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return courseService.listCourses(classId, operator);
    }

    /**
     * 编辑课程（改名/简介）
     */
    @PutMapping("/courses/{courseId}")
    public Course updateCourse(@PathVariable Long courseId, @RequestBody CourseRequest body,
                               HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return courseService.updateCourse(courseId, body.getName(), body.getDescription(), operator);
    }

    /**
     * 删除课程（含已发放课时不可删；待发放课时连带删）
     */
    @DeleteMapping("/courses/{courseId}")
    public Map<String, Object> deleteCourse(@PathVariable Long courseId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        courseService.deleteCourse(courseId, operator);
        return Map.of("success", true);
    }

    @Data
    public static class CourseRequest {
        private String name;
        private String description;
    }
}
