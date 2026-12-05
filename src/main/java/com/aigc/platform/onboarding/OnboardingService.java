package com.aigc.platform.onboarding;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 新手引导进度：完成状态从业务数据实时推导，跳过状态落库。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OnboardingService {

    /** 普通创作者 5 步主路径 */
    private static final List<String> CREATOR_STEPS = List.of(
            "create_project", "outline", "script", "split_shots", "first_video");
    /** 教师 3 步 */
    private static final List<String> TEACHER_STEPS = List.of(
            "create_class", "add_students", "assign_and_review");

    private static final Set<String> ALL_STEPS = Set.of(
            "create_project", "outline", "script", "split_shots", "first_video",
            "create_class", "add_students", "assign_and_review");

    private final OnboardingProgressRepository progressRepository;
    private final JdbcTemplate jdbcTemplate;

    @Transactional(readOnly = true)
    public Map<String, Object> getProgress(Long userId) {
        String role = jdbcTemplate.query(
                "SELECT role FROM user_account WHERE id = ?",
                rs -> rs.next() ? rs.getString(1) : null, userId);

        boolean admin = "ADMIN".equals(role);
        boolean teacher = "TEACHER".equals(role);
        // 平台管理员不展示新手引导
        List<String> stepKeys = admin ? List.of() : (teacher ? TEACHER_STEPS : CREATOR_STEPS);

        Map<String, Boolean> derived = admin
                ? Map.of()
                : (teacher ? deriveTeacher(userId) : deriveCreator(userId));
        Map<String, String> skipped = progressRepository.findByUserId(userId).stream()
                .filter(p -> "SKIPPED".equals(p.getStatus()))
                .collect(Collectors.toMap(OnboardingProgress::getStepKey, OnboardingProgress::getStatus, (a, b) -> b));

        List<Map<String, Object>> steps = new ArrayList<>();
        int doneCount = 0;
        for (String key : stepKeys) {
            boolean done = Boolean.TRUE.equals(derived.get(key));
            if (done) {
                doneCount += 1;
            }
            Map<String, Object> step = new LinkedHashMap<>();
            step.put("key", key);
            step.put("status", done ? "DONE" : (skipped.containsKey(key) ? "SKIPPED" : "PENDING"));
            steps.add(step);
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("role", teacher ? "TEACHER" : "CREATOR");
        body.put("total", stepKeys.size());
        body.put("done", doneCount);
        body.put("steps", steps);
        return body;
    }

    @Transactional
    public Map<String, Object> skip(Long userId, String stepKey) {
        if (!ALL_STEPS.contains(stepKey)) {
            throw new BusinessException("INVALID", "未知的引导步骤: " + stepKey);
        }
        OnboardingProgress record = progressRepository.findByUserIdAndStepKey(userId, stepKey)
                .orElseGet(() -> OnboardingProgress.builder()
                        .userId(userId)
                        .stepKey(stepKey)
                        .build());
        record.setStatus("SKIPPED");
        record.setUpdatedAt(LocalDateTime.now());
        progressRepository.save(record);
        return Map.of("stepKey", stepKey, "status", "SKIPPED");
    }

    // ---------- 完成状态推导 ----------

    private Map<String, Boolean> deriveCreator(Long userId) {
        Map<String, Boolean> result = new LinkedHashMap<>();
        result.put("create_project", exists(
                "SELECT COUNT(1) FROM project p WHERE p.owner_id = ? AND p.deleted_at IS NULL", userId));
        result.put("outline", exists(
                "SELECT COUNT(1) FROM project p WHERE p.owner_id = ? AND p.deleted_at IS NULL "
                        + "AND p.outline_json IS NOT NULL AND TRIM(p.outline_json) <> ''", userId));
        result.put("script", exists(
                "SELECT COUNT(1) FROM script s "
                        + "JOIN episode e ON s.episode_id = e.id "
                        + "JOIN project p ON e.project_id = p.id "
                        + "WHERE p.owner_id = ? AND s.scope = 'EPISODE' AND LENGTH(s.content) > 200", userId));
        result.put("split_shots", exists(
                "SELECT COUNT(1) FROM shot s "
                        + "JOIN episode e ON s.episode_id = e.id "
                        + "JOIN project p ON e.project_id = p.id WHERE p.owner_id = ?", userId));
        result.put("first_video", exists(
                "SELECT COUNT(1) FROM output o "
                        + "JOIN shot s ON o.shot_id = s.id "
                        + "JOIN episode e ON s.episode_id = e.id "
                        + "JOIN project p ON e.project_id = p.id "
                        + "WHERE p.owner_id = ? AND o.type = 'VIDEO'", userId));
        return result;
    }

    private Map<String, Boolean> deriveTeacher(Long userId) {
        Map<String, Boolean> result = new LinkedHashMap<>();
        result.put("create_class", exists(
                "SELECT COUNT(1) FROM class_group g WHERE g.created_by = ?", userId));
        result.put("add_students", exists(
                "SELECT COUNT(1) FROM class_student cs "
                        + "JOIN class_group g ON cs.class_id = g.id WHERE g.created_by = ?", userId));
        result.put("assign_and_review", exists(
                "SELECT COUNT(1) FROM assignment a "
                        + "JOIN class_group g ON a.class_id = g.id "
                        + "WHERE g.created_by = ? AND EXISTS ("
                        + "SELECT 1 FROM assignment_submission s WHERE s.assignment_id = a.id)", userId));
        return result;
    }

    private boolean exists(String sql, Long userId) {
        Integer count = jdbcTemplate.query(sql, rs -> rs.next() ? rs.getInt(1) : 0, userId);
        return count != null && count > 0;
    }
}
