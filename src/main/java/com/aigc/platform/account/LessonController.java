package com.aigc.platform.account;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

/**
 * 课时管理控制器
 * 课时挂课程（课程属于班级）：教师按课程排课时表，按课时给全班统一发放额度
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class LessonController {

    private final LessonService lessonService;
    private final RoleGuard roleGuard;

    /**
     * 课时表（按课程）
     */
    @GetMapping("/courses/{courseId}/lessons")
    public List<Lesson> getLessons(@PathVariable Long courseId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return lessonService.getLessons(courseId, operator);
    }

    /**
     * 批量创建课时（挂课程，从当前最大课时号顺延）
     */
    @PostMapping("/courses/{courseId}/lessons")
    public List<Lesson> batchCreate(@PathVariable Long courseId, @RequestBody BatchCreateRequest body,
                                     HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return lessonService.batchCreateLessons(courseId, body.getCount(),
                body.getAmountPerStudent(), body.getTitlePrefix(), operator);
    }

    /**
     * 编辑课时（仅待发放状态）
     */
    @PutMapping("/lessons/{lessonId}")
    public Lesson updateLesson(@PathVariable Long lessonId, @RequestBody UpdateLessonRequest body,
                                HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return lessonService.updateLesson(lessonId, body.getTitle(), body.getAmountPerStudent(), operator);
    }

    /**
     * 删除课时（仅待发放状态）
     */
    @DeleteMapping("/lessons/{lessonId}")
    public Map<String, Object> deleteLesson(@PathVariable Long lessonId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        lessonService.deleteLesson(lessonId, operator);
        return Map.of("success", true);
    }

    /**
     * 按课时发放：班级余额 -> 全班每名学生
     */
    @PostMapping("/lessons/{lessonId}/dispatch")
    public Lesson dispatchLesson(@PathVariable Long lessonId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return lessonService.dispatchLesson(lessonId, operator);
    }

    /**
     * 课时结课：回收全班学生剩余额度到班级，课时置为已结课
     */
    @PostMapping("/lessons/{lessonId}/settle")
    public LessonService.SettleResult settleLesson(@PathVariable Long lessonId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return lessonService.settleLesson(lessonId, operator);
    }

    @Data
    public static class BatchCreateRequest {
        private Integer count;
        private Long amountPerStudent;
        private String titlePrefix;
    }

    @Data
    public static class UpdateLessonRequest {
        private String title;
        private Long amountPerStudent;
    }
}
