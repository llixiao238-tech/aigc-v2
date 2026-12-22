package com.aigc.platform.account;

import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 内测账号申请控制器：
 * - POST /api/beta-requests：公开入口，收集访客联系方式并异步推送通知
 * - GET/PATCH /api/admin/beta-requests：管理员后台查看与标记处理状态
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class BetaRequestController {

    private static final int RATE_LIMIT_MAX = 6;
    private static final long RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000L;

    private final BetaRequestRepository betaRequestRepository;
    private final BetaRequestNotifier betaRequestNotifier;
    private final RoleGuard roleGuard;

    private final Map<String, Deque<Long>> rateBuckets = new ConcurrentHashMap<>();

    @PostMapping("/api/beta-requests")
    public ResponseEntity<Map<String, Object>> submit(
            @RequestBody SubmitBetaRequest body,
            HttpServletRequest request) {
        String contact = body == null || body.getContact() == null ? "" : body.getContact().trim();
        if (contact.length() < 3) {
            return ResponseEntity.badRequest().body(Map.of(
                    "code", "INVALID_CONTACT",
                    "message", "请输入有效的联系方式（邮箱、微信号或手机号）"
            ));
        }
        if (contact.length() > 160) {
            return ResponseEntity.badRequest().body(Map.of(
                    "code", "INVALID_CONTACT",
                    "message", "联系方式过长，请精简后再发送"
            ));
        }

        String clientIp = extractClientIp(request);
        if (!allowRequest(clientIp)) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of(
                    "code", "RATE_LIMITED",
                    "message", "提交过于频繁，请稍后再试"
            ));
        }

        String ua = request.getHeader("User-Agent");
        if (ua != null && ua.length() > 250) ua = ua.substring(0, 250);

        BetaRequest entity = BetaRequest.builder()
                .contact(contact)
                .clientIp(clientIp)
                .userAgent(ua)
                .status(BetaRequest.Status.PENDING)
                .notified(false)
                .createdAt(LocalDateTime.now())
                .build();
        entity = betaRequestRepository.save(entity);
        log.info("收到内测账号申请 #{} contact={} ip={}", entity.getId(), contact, clientIp);

        betaRequestNotifier.dispatchAsync(entity.getId());

        return ResponseEntity.ok(Map.of(
                "success", true,
                "id", entity.getId(),
                "message", "已收到你的联系方式，我们会尽快联系你开通内测账号"
        ));
    }

    @GetMapping("/api/admin/beta-requests")
    public Map<String, Object> list(HttpServletRequest request) {
        roleGuard.requireAdmin(request);
        List<BetaRequest> items = betaRequestRepository.findAllByOrderByCreatedAtDesc();
        long pendingCount = betaRequestRepository.countByStatus(BetaRequest.Status.PENDING);
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("items", items);
        res.put("pendingCount", pendingCount);
        res.put("webhookConfigured", betaRequestNotifier.isWebhookConfigured());
        res.put("emailConfigured", betaRequestNotifier.isEmailConfigured());
        res.put("notifyEmail", betaRequestNotifier.getNotifyEmail());
        return res;
    }

    @PatchMapping("/api/admin/beta-requests/{id}")
    public ResponseEntity<Map<String, Object>> updateStatus(
            @PathVariable Long id,
            @RequestBody UpdateBetaRequest body,
            HttpServletRequest request) {
        roleGuard.requireAdmin(request);
        BetaRequest entity = betaRequestRepository.findById(id).orElse(null);
        if (entity == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "记录不存在"));
        }
        if (body != null && body.getStatus() != null && !body.getStatus().isBlank()) {
            try {
                entity.setStatus(BetaRequest.Status.valueOf(body.getStatus().trim().toUpperCase()));
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", "无效状态值"));
            }
        }
        if (body != null && body.getNote() != null) {
            String note = body.getNote().trim();
            entity.setNote(note.length() > 500 ? note.substring(0, 500) : note);
        }
        betaRequestRepository.save(entity);
        return ResponseEntity.ok(Map.of("success", true, "item", entity));
    }

    private boolean allowRequest(String ip) {
        long now = Instant.now().toEpochMilli();
        Deque<Long> q = rateBuckets.computeIfAbsent(ip, k -> new ArrayDeque<>());
        synchronized (q) {
            while (!q.isEmpty() && now - q.peekFirst() > RATE_LIMIT_WINDOW_MS) {
                q.pollFirst();
            }
            if (q.size() >= RATE_LIMIT_MAX) return false;
            q.addLast(now);
            return true;
        }
    }

    private String extractClientIp(HttpServletRequest req) {
        String xff = req.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            return xff.split(",")[0].trim();
        }
        String realIp = req.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        String remote = req.getRemoteAddr();
        return remote == null ? "unknown" : remote;
    }

    @Data
    public static class SubmitBetaRequest {
        private String contact;
    }

    @Data
    public static class UpdateBetaRequest {
        private String status;
        private String note;
    }
}
