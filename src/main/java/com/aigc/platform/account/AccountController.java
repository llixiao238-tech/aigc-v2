package com.aigc.platform.account;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import com.aigc.platform.shared.token.TokenRecord;
import com.aigc.platform.shared.token.TokenRecordRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 账户控制器（个人账户域）
 * 登录注册 + 个人积分总览/消耗明细 + 积分申请 + 临时积分
 * 审批等管理行为在 /api/admin 域（见 ApprovalController）
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AccountController {

    private final AccountService accountService;
    private final AuthInterceptor authInterceptor;
    private final TokenRecordRepository tokenRecordRepository;
    private final TempTokenService tempTokenService;
    private final ClassStudentRepository classStudentRepository;
    private final ClassGroupRepository classGroupRepository;
    private final CourseRepository courseRepository;
    private final LessonRepository lessonRepository;

    @Value("${app.account.self-register-enabled:false}")
    private boolean selfRegisterEnabled;

    /**
     * 登录
     */
    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody LoginRequest request, HttpServletResponse response) {
        UserAccount account = accountService.login(request.getUsername(), request.getPassword());
        String token = authInterceptor.createToken(account.getId());
        // 媒体资源请求不带 Authorization 头，登录时同步下发鉴权 Cookie
        response.addCookie(AuthInterceptor.buildCookie(token, AuthInterceptor.TOKEN_TTL_SECONDS));
        return Map.of(
                "token", token,
                "userId", account.getId(),
                "username", account.getUsername(),
                "role", account.getRole().name(),
                "tokenBalance", account.getTokenBalance(),
                "passwordResetRequired", Boolean.TRUE.equals(account.getPasswordResetRequired())
        );
    }

    /**
     * 自助注册（默认关闭，内测期间仅由管理员开通账号）
     */
    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody LoginRequest request, HttpServletResponse response) {
        if (!selfRegisterEnabled) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "code", "REGISTER_CLOSED",
                    "message", "内测期间暂不开放自助注册，请提供联系方式获取内测账号，问题可联系 llixiao238@gmail.com"
            ));
        }
        UserAccount account = accountService.register(request.getUsername(), request.getPassword());
        String token = authInterceptor.createToken(account.getId());
        response.addCookie(AuthInterceptor.buildCookie(token, AuthInterceptor.TOKEN_TTL_SECONDS));
        return ResponseEntity.ok(Map.of(
                "token", token,
                "userId", account.getId(),
                "username", account.getUsername(),
                "role", account.getRole().name(),
                "tokenBalance", account.getTokenBalance(),
                "passwordResetRequired", Boolean.TRUE.equals(account.getPasswordResetRequired())
        ));
    }

    /**
     * 登出
     */
    @PostMapping("/logout")
    public Map<String, Object> logout(@RequestHeader(value = "Authorization", required = false) String auth,
                                      HttpServletResponse response) {
        if (auth != null && auth.startsWith(AuthInterceptor.TOKEN_PREFIX)) {
            authInterceptor.revokeToken(auth.substring(AuthInterceptor.TOKEN_PREFIX.length()));
        }
        response.addCookie(AuthInterceptor.clearCookie());
        return Map.of("success", true);
    }

    /**
     * 积分总览（当前登录用户的个人数据）
     */
    @GetMapping("/account/token/overview")
    public Map<String, Object> tokenOverview(HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        UserAccount account = accountService.getById(userId);

        LocalDateTime todayStart = LocalDate.now().atStartOfDay();
        LocalDateTime monthStart = LocalDate.now().withDayOfMonth(1).atStartOfDay();
        LocalDateTime now = LocalDateTime.now();

        long todayConsumed = tokenRecordRepository.sumTokenCountByUserIdAndOccurredAtBetween(userId, todayStart, now);
        long monthConsumed = tokenRecordRepository.sumTokenCountByUserIdAndOccurredAtBetween(userId, monthStart, now);

        List<TokenRecord> monthRecords = tokenRecordRepository
                .findByUserIdAndOccurredAtBetween(userId, monthStart, now);
        java.util.Map<String, Long> byScene = new java.util.LinkedHashMap<>();
        for (TokenRecord record : monthRecords) {
            String sceneKey = record.getScene() == null ? "UNKNOWN" : record.getScene();
            long tokens = record.getTokenCount() == null ? 0L : record.getTokenCount();
            byScene.merge(sceneKey, tokens, Long::sum);
        }
        List<Map<String, Object>> distribution = byScene.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .map(entry -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("scene", entry.getKey());
                    item.put("tokens", entry.getValue());
                    return item;
                })
                .toList();

        return Map.of(
                "balance", account.getTokenBalance(),
                "todayConsumed", todayConsumed,
                "monthConsumed", monthConsumed,
                "distribution", distribution
        );
    }

    /**
     * 积分消耗明细（仅本人记录）
     */
    @GetMapping("/account/token/records")
    public Page<TokenRecord> tokenRecords(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(required = false) String scene,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        Pageable pageable = PageRequest.of(page, size);

        // 默认查最近 30 天
        LocalDateTime start = startDate != null ? startDate.atStartOfDay() : LocalDate.now().minusDays(30).atStartOfDay();
        LocalDateTime end = endDate != null ? endDate.atTime(LocalTime.MAX) : LocalDateTime.now();

        if (scene != null && !scene.isEmpty()) {
            return tokenRecordRepository.findByUserIdAndOccurredAtBetweenAndSceneOrderByOccurredAtDesc(
                    userId, start, end, scene, pageable);
        }
        return tokenRecordRepository.findByUserIdAndOccurredAtBetweenOrderByOccurredAtDesc(
                userId, start, end, pageable);
    }

    // ==================== 积分申请（学生） ====================

    /**
     * 提交积分申请
     */
    @PostMapping("/account/token-requests")
    public TokenRequest createTokenRequest(@RequestBody TokenRequestCreateRequest request, HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        return accountService.createTokenRequest(userId, request.getAmount(), request.getReason());
    }

    /**
     * 查看自己的申请列表
     */
    @GetMapping("/account/token-requests")
    public List<TokenRequest> getMyTokenRequests(HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        return accountService.getMyRequests(userId);
    }

    // ==================== 临时积分（学生） ====================

    /**
     * 申请临时积分（从班级余额扣除，24小时有效）
     */
    @PostMapping("/account/temp-tokens")
    public TempToken applyTempToken(@RequestBody TempTokenApplyRequest request, HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        return tempTokenService.applyTempToken(userId, request.getClassId(), request.getAmount(), request.getReason());
    }

    /**
     * 查看自己的活跃临时积分
     */
    @GetMapping("/account/temp-tokens")
    public List<TempToken> getMyTempTokens(HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        return tempTokenService.getActiveTempTokens(userId);
    }

    /**
     * 获取学生所属的班级列表
     */
    @GetMapping("/account/my-classes")
    public List<ClassStudent> getMyClasses(HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        return classStudentRepository.findByStudentId(userId);
    }

    /**
     * 我的课程（学生）：所在班级的课程列表（含课时统计）+ 课时发放到账记录
     */
    @GetMapping("/account/my-courses")
    public Map<String, Object> getMyCourses(HttpServletRequest httpRequest) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        List<ClassStudent> memberships = classStudentRepository.findByStudentId(userId);
        if (memberships.isEmpty()) {
            return Map.of("class", Map.of(), "courses", List.of(), "history", List.of());
        }
        Long classId = memberships.get(0).getClassId(); // 一生一班

        Map<String, Object> classInfo = classGroupRepository.findById(classId)
                .map(g -> Map.<String, Object>of("id", g.getId(), "name", g.getName()))
                .orElse(Map.of());

        List<Course> courses = courseRepository.findByClassIdOrderByIdAsc(classId);
        List<Long> courseIds = courses.stream().map(Course::getId).toList();

        List<Map<String, Object>> courseDtos;
        List<Map<String, Object>> history;
        if (courseIds.isEmpty()) {
            courseDtos = List.of();
            history = List.of();
        } else {
            Map<Long, List<Lesson>> byCourse = lessonRepository.findByCourseIdIn(courseIds).stream()
                    .collect(Collectors.groupingBy(Lesson::getCourseId));
            courseDtos = courses.stream().map(course -> {
                List<Lesson> lessons = byCourse.getOrDefault(course.getId(), List.of());
                Map<String, Object> dto = new LinkedHashMap<>();
                dto.put("id", course.getId());
                dto.put("name", course.getName());
                dto.put("description", course.getDescription());
                dto.put("lessonCount", lessons.size());
                dto.put("dispatchedCount", lessons.stream()
                        .filter(l -> l.getStatus() == Lesson.Status.DISPATCHED).count());
                return dto;
            }).toList();

            history = lessonRepository
                    .findByCourseIdInAndStatusOrderByDispatchedAtDesc(courseIds, Lesson.Status.DISPATCHED)
                    .stream()
                    .map(lesson -> {
                        String courseName = courses.stream()
                                .filter(c -> c.getId().equals(lesson.getCourseId()))
                                .findFirst().map(Course::getName).orElse("");
                        Map<String, Object> item = new LinkedHashMap<>();
                        item.put("courseName", courseName);
                        item.put("lessonNo", lesson.getLessonNo());
                        item.put("title", lesson.getTitle());
                        item.put("amountPerStudent", lesson.getAmountPerStudent());
                        item.put("dispatchedAt", lesson.getDispatchedAt());
                        return item;
                    }).toList();
        }
        return Map.of("class", classInfo, "courses", courseDtos, "history", history);
    }

    /**
     * 修改本人密码
     */
    @PutMapping("/account/password")
    public Map<String, Object> changePassword(@RequestBody ChangePasswordRequest request,
                                             HttpServletRequest httpRequest,
                                             HttpServletResponse response) {
        Long userId = (Long) httpRequest.getAttribute("userId");
        accountService.changePassword(userId, request.getCurrentPassword(), request.getNewPassword());
        // 旧令牌已被吊销，为当前会话换发一张新令牌，避免用户改密后被动登出
        String token = authInterceptor.createToken(userId);
        response.addCookie(AuthInterceptor.buildCookie(token, AuthInterceptor.TOKEN_TTL_SECONDS));
        return Map.of("success", true, "token", token);
    }

    // --- DTO ---

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChangePasswordRequest {
        private String currentPassword;
        private String newPassword;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class LoginRequest {
        private String username;
        private String password;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TokenRequestCreateRequest {
        private Long amount;
        private String reason;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TempTokenApplyRequest {
        private Long classId;
        private Long amount;
        private String reason;
    }
}