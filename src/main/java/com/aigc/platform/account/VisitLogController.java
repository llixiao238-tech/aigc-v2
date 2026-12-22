package com.aigc.platform.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 访客记录接口：
 * - POST /api/visit：公开上报接口（兼容 sendBeacon text/plain 与 fetch application/json）
 * - GET /api/admin/visitors：仅平台管理员查看访客统计与明细
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class VisitLogController {

    private static final int RATE_LIMIT_MAX = 60;
    private static final long RATE_LIMIT_WINDOW_MS = 60 * 1000L;
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("MM-dd");

    private final VisitLogRepository visitLogRepository;
    private final AuthTokenRepository authTokenRepository;
    private final UserAccountRepository userAccountRepository;
    private final RoleGuard roleGuard;
    private final ObjectMapper objectMapper;

    private final Map<String, Deque<Long>> rateBuckets = new ConcurrentHashMap<>();

    @PostMapping("/api/visit")
    public ResponseEntity<Map<String, Object>> record(
            @RequestBody(required = false) String rawBody,
            HttpServletRequest request) {
        String ip = extractClientIp(request);
        if (!allowRequest(ip)) {
            return ResponseEntity.status(429).body(Map.of("ok", false));
        }

        Map<String, Object> body = parsePayload(rawBody);
        String page = normalizePage(str(body.get("page")));
        String pageTitle = trim(str(body.get("title")), 120);
        String referrer = trim(str(body.get("referrer")), 500);
        String screen = trim(str(body.get("screen")), 32);
        String visitorId = trim(str(body.get("visitorId")), 64);
        String sessionId = trim(str(body.get("sessionId")), 64);

        String ua = trim(request.getHeader("User-Agent"), 300);
        if (visitorId == null || visitorId.isBlank()) {
            visitorId = "anon-" + Integer.toHexString((ip + "|" + safe(ua)).hashCode());
        }

        String deviceType = detectDevice(ua);
        String os = detectOs(ua);
        String browser = detectBrowser(ua);

        Long userId = null;
        String username = null;
        String token = extractAuthToken(request);
        if (token != null) {
            AuthToken at = authTokenRepository.findByToken(token).orElse(null);
            if (at != null && at.getExpiresAt() != null && at.getExpiresAt().isAfter(LocalDateTime.now())) {
                userId = at.getUserId();
                UserAccount u = userAccountRepository.findById(userId).orElse(null);
                if (u != null) username = u.getUsername();
            }
        }

        VisitLog entity = VisitLog.builder()
                .visitorId(visitorId)
                .sessionId(sessionId)
                .page(page)
                .pageTitle(pageTitle)
                .referrer(referrer)
                .clientIp(trim(ip, 64))
                .deviceType(deviceType)
                .os(os)
                .browser(browser)
                .screen(screen)
                .userAgent(ua)
                .userId(userId)
                .username(username)
                .createdAt(LocalDateTime.now())
                .build();
        visitLogRepository.save(entity);
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @GetMapping("/api/admin/visitors")
    public Map<String, Object> list(
            @RequestParam(defaultValue = "7") int days,
            @RequestParam(defaultValue = "true") boolean excludeBots,
            @RequestParam(defaultValue = "200") int limit,
            HttpServletRequest request) {
        roleGuard.requireAdmin(request);

        int safeLimit = Math.max(20, Math.min(limit, 500));
        int safeDays = Math.max(0, Math.min(days, 90));
        LocalDateTime todayStart = LocalDate.now().atStartOfDay();
        LocalDateTime rangeStart = safeDays > 0
                ? LocalDate.now().minusDays(safeDays - 1L).atStartOfDay()
                : null;

        List<VisitLog> allLogs = visitLogRepository.findAll();
        long totalPv = 0;
        Set<String> totalUvSet = new HashSet<>();
        long todayPv = 0;
        Set<String> todayUvSet = new HashSet<>();
        long rangePv = 0;
        Set<String> rangeUvSet = new HashSet<>();
        long mobileCount = 0;
        long desktopCount = 0;
        long tabletCount = 0;
        long botCount = 0;

        Map<String, long[]> pagePv = new HashMap<>();
        Map<String, Set<String>> pageUv = new HashMap<>();
        Map<LocalDate, long[]> dayPv = new HashMap<>();
        Map<LocalDate, Set<String>> dayUv = new HashMap<>();

        for (VisitLog v : allLogs) {
            boolean isBot = "bot".equals(v.getDeviceType());
            if (isBot) botCount++;
            if (excludeBots && isBot) continue;

            totalPv++;
            totalUvSet.add(v.getVisitorId());

            LocalDateTime ts = v.getCreatedAt();
            if (ts != null && !ts.isBefore(todayStart)) {
                todayPv++;
                todayUvSet.add(v.getVisitorId());
            }

            boolean inRange = rangeStart == null || (ts != null && !ts.isBefore(rangeStart));
            if (inRange) {
                rangePv++;
                rangeUvSet.add(v.getVisitorId());

                if ("mobile".equals(v.getDeviceType())) mobileCount++;
                else if ("tablet".equals(v.getDeviceType())) tabletCount++;
                else if (!isBot) desktopCount++;

                pagePv.computeIfAbsent(v.getPage(), k -> new long[1])[0]++;
                pageUv.computeIfAbsent(v.getPage(), k -> new HashSet<>()).add(v.getVisitorId());

                if (ts != null) {
                    LocalDate d = ts.toLocalDate();
                    dayPv.computeIfAbsent(d, k -> new long[1])[0]++;
                    dayUv.computeIfAbsent(d, k -> new HashSet<>()).add(v.getVisitorId());
                }
            }
        }

        List<Map<String, Object>> topPages = pagePv.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue()[0], a.getValue()[0]))
                .limit(12)
                .map(e -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("page", e.getKey());
                    m.put("pv", e.getValue()[0]);
                    m.put("uv", pageUv.getOrDefault(e.getKey(), Set.of()).size());
                    return m;
                })
                .toList();

        int trendDays = safeDays > 0 ? Math.min(safeDays, 30) : 14;
        List<Map<String, Object>> daily = new ArrayList<>();
        for (int i = trendDays - 1; i >= 0; i--) {
            LocalDate d = LocalDate.now().minusDays(i);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("date", d.format(DAY_FMT));
            m.put("pv", dayPv.getOrDefault(d, new long[1])[0]);
            m.put("uv", dayUv.getOrDefault(d, Set.of()).size());
            daily.add(m);
        }

        List<VisitLog> recentRaw = rangeStart != null
                ? visitLogRepository.findByCreatedAtGreaterThanEqualOrderByCreatedAtDesc(
                        rangeStart, PageRequest.of(0, safeLimit))
                : visitLogRepository.findAllByOrderByCreatedAtDesc(PageRequest.of(0, safeLimit));
        List<VisitLog> items = excludeBots
                ? recentRaw.stream().filter(v -> !"bot".equals(v.getDeviceType())).toList()
                : recentRaw;

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("todayPv", todayPv);
        summary.put("todayUv", todayUvSet.size());
        summary.put("rangePv", rangePv);
        summary.put("rangeUv", rangeUvSet.size());
        summary.put("totalPv", totalPv);
        summary.put("totalUv", totalUvSet.size());
        summary.put("mobileCount", mobileCount);
        summary.put("tabletCount", tabletCount);
        summary.put("desktopCount", desktopCount);
        summary.put("botCount", botCount);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("summary", summary);
        res.put("topPages", topPages);
        res.put("daily", daily);
        res.put("items", items);
        return res;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parsePayload(String raw) {
        if (raw == null || raw.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(raw, Map.class);
        } catch (Exception e) {
            return Map.of();
        }
    }

    private String normalizePage(String p) {
        if (p == null || p.isBlank()) return "/";
        int qIdx = p.indexOf('?');
        String clean = qIdx >= 0 ? p.substring(0, qIdx) : p;
        int hIdx = clean.indexOf('#');
        if (hIdx >= 0) clean = clean.substring(0, hIdx);
        clean = clean.trim();
        if (clean.isEmpty()) return "/";
        if (!clean.startsWith("/")) clean = "/" + clean;
        return clean.length() > 250 ? clean.substring(0, 250) : clean;
    }

    private String detectDevice(String ua) {
        if (ua == null || ua.isBlank()) return "bot";
        String l = ua.toLowerCase();
        if (l.contains("bot") || l.contains("spider") || l.contains("crawler")
                || l.contains("slurp") || l.contains("curl/") || l.contains("wget/")
                || l.contains("python-urllib") || l.contains("python-requests")
                || l.contains("go-http-client") || l.contains("headless")) {
            return "bot";
        }
        if (l.contains("ipad") || l.contains("tablet")) return "tablet";
        if (l.contains("mobile") || l.contains("iphone") || l.contains("android")
                || l.contains("micromessenger")) {
            return "mobile";
        }
        return "desktop";
    }

    private String detectOs(String ua) {
        if (ua == null) return "-";
        String l = ua.toLowerCase();
        if (l.contains("iphone") || l.contains("ipad") || l.contains("ipod")) return "iOS";
        if (l.contains("android")) return "Android";
        if (l.contains("windows")) return "Windows";
        if (l.contains("mac os x") || l.contains("macintosh")) return "macOS";
        if (l.contains("linux")) return "Linux";
        return "其他";
    }

    private String detectBrowser(String ua) {
        if (ua == null) return "-";
        String l = ua.toLowerCase();
        if (l.contains("micromessenger")) return "微信内置";
        if (l.contains("edg/")) return "Edge";
        if (l.contains("qqbrowser")) return "QQ浏览器";
        if (l.contains("ucbrowser")) return "UC浏览器";
        if (l.contains("quark")) return "夸克";
        if (l.contains("firefox/")) return "Firefox";
        if (l.contains("chrome/") && !l.contains("edg/")) return "Chrome";
        if (l.contains("safari/") && !l.contains("chrome/")) return "Safari";
        return "其他";
    }

    private String extractAuthToken(HttpServletRequest request) {
        String auth = request.getHeader(AuthInterceptor.HEADER_AUTH);
        if (auth != null && auth.startsWith(AuthInterceptor.TOKEN_PREFIX)) {
            String t = auth.substring(AuthInterceptor.TOKEN_PREFIX.length()).trim();
            if (!t.isEmpty()) return t;
        }
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie c : cookies) {
                if (AuthInterceptor.COOKIE_AUTH.equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                    return c.getValue();
                }
            }
        }
        return null;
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
        if (xff != null && !xff.isBlank()) return xff.split(",")[0].trim();
        String realIp = req.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) return realIp.trim();
        String remote = req.getRemoteAddr();
        return remote == null ? "unknown" : remote;
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static String safe(String s) {
        return s == null ? "" : s;
    }

    private static String trim(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        if (t.isEmpty()) return null;
        return t.length() > max ? t.substring(0, max) : t;
    }
}
