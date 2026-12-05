package com.aigc.platform.account;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

/**
 * 用户管理控制器（仅平台管理员）
 * 开通教师/学生账号、调整用户角色
 */
@RestController
@RequestMapping("/api/admin/users")
@RequiredArgsConstructor
public class UserAdminController {

    private final AccountService accountService;
    private final RoleGuard roleGuard;
    private final UserAccountRepository userAccountRepository;

    /**
     * 全部用户列表
     */
    @GetMapping
    public List<UserAccount> listUsers(@RequestParam(required = false) String q,
                                       HttpServletRequest request) {
        roleGuard.requireAdmin(request);
        return accountService.searchAccounts(q);
    }

    /**
     * 启用 / 禁用账号（禁用会立即吊销该用户的所有令牌）
     */
    @PutMapping("/{userId}/disabled")
    public UserAccount setDisabled(@PathVariable Long userId, @RequestBody DisabledRequest body,
                                   HttpServletRequest request) {
        UserAccount operator = roleGuard.requireAdmin(request);
        return accountService.setDisabled(userId, Boolean.TRUE.equals(body.getDisabled()), operator);
    }

    /**
     * 创建账号（默认教师）
     */
    @PostMapping
    public UserAccount createAccount(@RequestBody CreateAccountRequest body, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireAdmin(request);
        return accountService.createAccount(body.getUsername(), body.getPassword(),
                body.getRole(), body.getTokenBalance());
    }

    /**
     * 调整用户角色
     */
    @PutMapping("/{userId}/role")
    public UserAccount changeRole(@PathVariable Long userId, @RequestBody RoleRequest body,
                                  HttpServletRequest request) {
        UserAccount operator = roleGuard.requireAdmin(request);
        return accountService.changeRole(userId, body.getRole(), operator);
    }

    /**
     * 分配/调整用户积分（ADD 增加 / SUBTRACT 扣减 / SET 设为）
     */
    @PostMapping("/{userId}/tokens")
    public UserAccount adjustTokens(@PathVariable Long userId, @RequestBody AdjustTokensRequest body,
                                    HttpServletRequest request) {
        UserAccount operator = roleGuard.requireAdmin(request);
        return accountService.adjustBalance(userId, body.getAmount(), body.getMode(), body.getNote(), operator);
    }

    /**
     * 平台管理员重置用户密码（下次登录需再次修改）
     */
    @PostMapping("/{userId}/password")
    public Map<String, Object> resetPassword(@PathVariable Long userId, @RequestBody ResetPasswordRequest body,
                                             HttpServletRequest request) {
        roleGuard.requireAdmin(request);
        accountService.resetPassword(userId, body.getNewPassword());
        return Map.of("success", true);
    }

    // --- DTO ---

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ResetPasswordRequest {
        private String newPassword;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DisabledRequest {
        private Boolean disabled;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateAccountRequest {
        private String username;
        private String password;
        private UserAccount.Role role;
        private Long tokenBalance;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RoleRequest {
        private UserAccount.Role role;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AdjustTokensRequest {
        private Long amount;
        /** ADD 增加 / SUBTRACT 扣减 / SET 设为 */
        private String mode;
        private String note;
    }
}