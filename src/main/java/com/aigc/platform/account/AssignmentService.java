package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.workshop.Project;
import com.aigc.platform.workshop.ProjectRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 作业服务
 * 教师按班级布置作业并评分；学生选择自己的项目提交
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AssignmentService {

    private final AssignmentRepository assignmentRepository;
    private final AssignmentSubmissionRepository submissionRepository;
    private final CourseRepository courseRepository;
    private final ClassStudentRepository classStudentRepository;
    private final UserAccountRepository userAccountRepository;
    private final ProjectRepository projectRepository;
    private final ClassGroupService classGroupService;

    /** 作业视图（含统计与学生自己的提交状态） */
    public record AssignmentView(Long id, Long classId, Long courseId, String courseName, String title,
                                 String description, LocalDateTime deadline, Long createdBy,
                                 LocalDateTime createdAt, long submissionCount, long gradedCount,
                                 SubmissionView mySubmission) {
    }

    /** 提交记录视图 */
    public record SubmissionView(Long id, Long studentId, String studentName, Long projectId,
                                 String projectName, Long episodeId, String note, String status,
                                 Integer score, String teacherComment, LocalDateTime submittedAt,
                                 LocalDateTime gradedAt) {
    }

    /* ============================ 教师侧 ============================ */

    @Transactional
    public Assignment create(Long classId, Long courseId, String title, String description,
                             LocalDateTime deadline, UserAccount operator) {
        classGroupService.requireClassAccess(classId, operator);
        if (title == null || title.trim().isEmpty()) {
            throw new BusinessException("INVALID", "作业标题不能为空");
        }
        if (courseId != null) {
            Course course = courseRepository.findById(courseId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "课程不存在"));
            if (!course.getClassId().equals(classId)) {
                throw new BusinessException("INVALID", "课程不属于该班级");
            }
        }
        Assignment assignment = Assignment.builder()
                .classId(classId)
                .courseId(courseId)
                .title(title.trim())
                .description(description == null || description.trim().isEmpty() ? null : description.trim())
                .deadline(deadline)
                .createdBy(operator.getId())
                .build();
        Assignment saved = assignmentRepository.save(assignment);
        log.info("Assignment {} '{}' created for class {} by {}",
                saved.getId(), saved.getTitle(), classId, operator.getId());
        return saved;
    }

    @Transactional(readOnly = true)
    public List<AssignmentView> listForClass(Long classId, UserAccount operator) {
        classGroupService.requireClassAccess(classId, operator);
        List<Assignment> assignments = assignmentRepository.findByClassIdOrderByIdDesc(classId);
        return buildViews(assignments, null);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> detail(Long assignmentId, UserAccount operator) {
        Assignment assignment = requireAssignment(assignmentId);
        classGroupService.requireClassAccess(assignment.getClassId(), operator);
        List<SubmissionView> submissions = submissionRepository
                .findByAssignmentIdOrderBySubmittedAtDesc(assignmentId).stream()
                .map(this::toView)
                .toList();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("assignment", buildViews(List.of(assignment), null).get(0));
        result.put("submissions", submissions);
        return result;
    }

    @Transactional
    public SubmissionView grade(Long submissionId, Integer score, String comment, UserAccount operator) {
        AssignmentSubmission submission = submissionRepository.findById(submissionId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "提交记录不存在"));
        Assignment assignment = requireAssignment(submission.getAssignmentId());
        classGroupService.requireClassAccess(assignment.getClassId(), operator);
        if (score == null || score < 0 || score > 100) {
            throw new BusinessException("INVALID", "评分需在 0-100 之间");
        }
        submission.setScore(score);
        submission.setTeacherComment(comment == null || comment.trim().isEmpty() ? null : comment.trim());
        submission.setStatus(AssignmentSubmission.Status.GRADED);
        submission.setGradedAt(LocalDateTime.now());
        submission.setGradedBy(operator.getId());
        AssignmentSubmission saved = submissionRepository.save(submission);
        log.info("Submission {} graded {} by {}", submissionId, score, operator.getId());
        return toView(saved);
    }

    @Transactional
    public void deleteAssignment(Long assignmentId, UserAccount operator) {
        Assignment assignment = requireAssignment(assignmentId);
        classGroupService.requireClassAccess(assignment.getClassId(), operator);
        submissionRepository.deleteByAssignmentId(assignmentId);
        assignmentRepository.delete(assignment);
        log.info("Assignment {} deleted by {}", assignmentId, operator.getId());
    }

    /* ============================ 学生侧 ============================ */

    @Transactional(readOnly = true)
    public List<AssignmentView> listForStudent(Long studentId) {
        Long classId = findStudentClassId(studentId);
        if (classId == null) {
            return List.of();
        }
        List<Assignment> assignments = assignmentRepository.findByClassIdOrderByIdDesc(classId);
        return buildViews(assignments, studentId);
    }

    @Transactional
    public SubmissionView submit(Long studentId, Long assignmentId, Long projectId, Long episodeId, String note) {
        Assignment assignment = requireAssignment(assignmentId);
        Long classId = findStudentClassId(studentId);
        if (classId == null || !classId.equals(assignment.getClassId())) {
            throw new BusinessException("FORBIDDEN", "你不在该作业所属班级");
        }
        if (projectId == null) {
            throw new BusinessException("INVALID", "请选择要提交的项目");
        }
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在"));
        if (!studentId.equals(project.getOwnerId())) {
            throw new BusinessException("FORBIDDEN", "只能提交自己的项目");
        }
        AssignmentSubmission submission = submissionRepository
                .findByAssignmentIdAndStudentId(assignmentId, studentId)
                .orElseGet(() -> AssignmentSubmission.builder()
                        .assignmentId(assignmentId)
                        .studentId(studentId)
                        .build());
        if (submission.getStatus() == AssignmentSubmission.Status.GRADED) {
            throw new BusinessException("ALREADY_GRADED", "作业已评分，不能重复提交");
        }
        String studentName = userAccountRepository.findById(studentId)
                .map(UserAccount::getUsername)
                .orElse("学生" + studentId);
        submission.setStudentName(studentName);
        submission.setProjectId(project.getId());
        submission.setProjectName(project.getName());
        submission.setEpisodeId(episodeId);
        submission.setNote(note == null || note.trim().isEmpty() ? null : note.trim());
        submission.setStatus(AssignmentSubmission.Status.SUBMITTED);
        submission.setSubmittedAt(LocalDateTime.now());
        AssignmentSubmission saved = submissionRepository.save(submission);
        log.info("Student {} submitted assignment {} with project {}", studentId, assignmentId, projectId);
        return toView(saved);
    }

    /* ============================ 内部方法 ============================ */

    private Assignment requireAssignment(Long assignmentId) {
        return assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "作业不存在"));
    }

    private Long findStudentClassId(Long studentId) {
        return classStudentRepository.findByStudentId(studentId).stream()
                .findFirst()
                .map(ClassStudent::getClassId)
                .orElse(null);
    }

    private List<AssignmentView> buildViews(List<Assignment> assignments, Long studentId) {
        if (assignments.isEmpty()) {
            return List.of();
        }
        List<Long> ids = assignments.stream().map(Assignment::getId).toList();
        Map<Long, List<AssignmentSubmission>> byAssignment = submissionRepository.findByAssignmentIdIn(ids).stream()
                .collect(Collectors.groupingBy(AssignmentSubmission::getAssignmentId));
        Map<Long, String> courseNames = assignmentCourseNames(assignments);
        return assignments.stream().map(assignment -> {
            List<AssignmentSubmission> submissions = byAssignment.getOrDefault(assignment.getId(), List.of());
            long gradedCount = submissions.stream()
                    .filter(s -> s.getStatus() == AssignmentSubmission.Status.GRADED)
                    .count();
            AssignmentSubmission mine = studentId == null ? null : submissions.stream()
                    .filter(s -> s.getStudentId().equals(studentId))
                    .findFirst()
                    .orElse(null);
            return new AssignmentView(
                    assignment.getId(), assignment.getClassId(), assignment.getCourseId(),
                    assignment.getCourseId() == null ? null : courseNames.get(assignment.getCourseId()),
                    assignment.getTitle(), assignment.getDescription(), assignment.getDeadline(),
                    assignment.getCreatedBy(), assignment.getCreatedAt(),
                    submissions.size(), gradedCount, mine == null ? null : toView(mine));
        }).toList();
    }

    private Map<Long, String> assignmentCourseNames(List<Assignment> assignments) {
        List<Long> courseIds = assignments.stream()
                .map(Assignment::getCourseId)
                .filter(id -> id != null)
                .distinct()
                .toList();
        if (courseIds.isEmpty()) {
            return Map.of();
        }
        return courseRepository.findAllById(courseIds).stream()
                .collect(Collectors.toMap(Course::getId, Course::getName, (a, b) -> a));
    }

    private SubmissionView toView(AssignmentSubmission s) {
        return new SubmissionView(s.getId(), s.getStudentId(), s.getStudentName(), s.getProjectId(),
                s.getProjectName(), s.getEpisodeId(), s.getNote(), s.getStatus().name(),
                s.getScore(), s.getTeacherComment(), s.getSubmittedAt(), s.getGradedAt());
    }
}
