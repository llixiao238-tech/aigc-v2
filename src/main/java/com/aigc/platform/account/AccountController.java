package com.aigc.platform.account;

import com.aigc.platform.shared.token.TokenRecord;
import com.aigc.platform.shared.token.TokenRecordRepository;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Map;

/**
 * 账户控制器
 * 登录 + Token 总览 + 消耗明细
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AccountController {

    private final AccountService accountService;
    private final AuthInterceptor authInterceptor;
    private final TokenRecordRepository tokenRecordRepository;

    /**
     * 登录
     */
    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody LoginRequest request) {
        UserAccount account = accountService.login(request.getUsername(), request.getPassword());
        String token = authInterceptor.createToken(account.getId());
        return Map.of(
                "token", token,
                "userId", account.getId(),
                "username", account.getUsername(),
                "tokenBalance", account.getTokenBalance()
        );
    }

    /**
     * 登出
     */
    @PostMapping("/logout")
    public Map<String, Object> logout(@RequestHeader("Authorization") String auth) {
        String token = auth.substring("Bearer ".length());
        authInterceptor.revokeToken(token);
        return Map.of("success", true);
    }

    /**
     * Token 总览
     */
    @GetMapping("/account/token/overview")
    public Map<String, Object> tokenOverview() {
        UserAccount account = accountService.getCurrentAccount();

        LocalDateTime todayStart = LocalDate.now().atStartOfDay();
        LocalDateTime monthStart = LocalDate.now().withDayOfMonth(1).atStartOfDay();
        LocalDateTime now = LocalDateTime.now();

        long todayConsumed = tokenRecordRepository.sumTokenCountByOccurredAtBetween(todayStart, now);
        long monthConsumed = tokenRecordRepository.sumTokenCountByOccurredAtBetween(monthStart, now);

        return Map.of(
                "balance", account.getTokenBalance(),
                "todayConsumed", todayConsumed,
                "monthConsumed", monthConsumed
        );
    }

    /**
     * Token 消耗明细
     */
    @GetMapping("/account/token/records")
    public Page<TokenRecord> tokenRecords(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(required = false) String scene,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {

        Pageable pageable = PageRequest.of(page, size);

        // 默认查最近 30 天
        LocalDateTime start = startDate != null ? startDate.atStartOfDay() : LocalDate.now().minusDays(30).atStartOfDay();
        LocalDateTime end = endDate != null ? endDate.atTime(LocalTime.MAX) : LocalDateTime.now();

        if (scene != null && !scene.isEmpty()) {
            return tokenRecordRepository.findByOccurredAtBetweenAndSceneOrderByOccurredAtDesc(start, end, scene, pageable);
        }
        return tokenRecordRepository.findByOccurredAtBetweenOrderByOccurredAtDesc(start, end, pageable);
    }

    // --- DTO ---

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class LoginRequest {
        private String username;
        private String password;
    }
}
