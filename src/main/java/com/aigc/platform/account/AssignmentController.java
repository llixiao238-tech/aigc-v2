package com.aigc.platform.account;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 作业控制器
 * 教师：布置作业、查看提交、评分；学生：查看班级作业、提交自己的项目
 */
@RestController
@RequiredArgsConstructor
public class AssignmentController {

    private final AssignmentService assignmentService;
    private final RoleGuard roleGuard;

    /* ============================ 教师侧 ============================ */

    @PostMapping("/api/admin/classes/{classId}/assignments")
    public Assignment createAssignment(@PathVariable Long classId, @RequestBody CreateAssignmentRequest body,
                                       HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return assignmentService.create(classId, body.getCourseId(), body.getTitle(),
                body.getDescription(), body.getDeadline(), operator);
    }

    @GetMapping("/api/admin/classes/{classId}/assignments")
    public List<AssignmentService.AssignmentView> listAssignments(@PathVariable Long classId,
                                                                  HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return assignmentService.listForClass(classId, operator);
    }

    @GetMapping("/api/admin/assignments/{assignmentId}")
    public Map<String, Object> getAssignment(@PathVariable Long assignmentId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return assignmentService.detail(assignmentId, operator);
    }

    @DeleteMapping("/api/admin/assignments/{assignmentId}")
    public Map<String, Object> deleteAssignment(@PathVariable Long assignmentId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        assignmentService.deleteAssignment(assignmentId, operator);
        return Map.of("success", true);
    }

    @PutMapping("/api/admin/assignment-submissions/{submissionId}/grade")
    public AssignmentService.SubmissionView gradeSubmission(@PathVariable Long submissionId,
                                                            @RequestBody GradeRequest body,
                                                            HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return assignmentService.grade(submissionId, body.getScore(), body.getComment(), operator);
    }

    /* ============================ 学生侧 ============================ */

    @GetMapping("/api/account/my-assignments")
    public List<AssignmentService.AssignmentView> myAssignments(HttpServletRequest request) {
        Long userId = (Long) request.getAttribute("userId");
        return assignmentService.listForStudent(userId);
    }

    @PostMapping("/api/account/assignments/{assignmentId}/submit")
    public AssignmentService.SubmissionView submitAssignment(@PathVariable Long assignmentId,
                                                             @RequestBody SubmitRequest body,
                                                             HttpServletRequest request) {
        Long userId = (Long) request.getAttribute("userId");
        return assignmentService.submit(userId, assignmentId, body.getProjectId(),
                body.getEpisodeId(), body.getNote());
    }

    /* ============================ DTO ============================ */

    @Data
    public static class CreateAssignmentRequest {
        private String title;
        private String description;
        private LocalDateTime deadline;
        private Long courseId;
    }

    @Data
    public static class GradeRequest {
        private Integer score;
        private String comment;
    }

    @Data
    public static class SubmitRequest {
        private Long projectId;
        private Long episodeId;
        private String note;
    }
}
